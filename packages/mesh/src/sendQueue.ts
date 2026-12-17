/**
 * MeshClient's send queue (MeshClient.ts): it respects the radio's TX queue (QueueStatus,
 * RADIO_TX_QUEUE_SIZE slots), paces writes (~200 ms apart, texts further apart for the firmware's
 * rate limit), and holds writes while a settings commit reboots the radio (settingsTransaction.ts).
 * What it wrote and waits on is its DeliveryTracker's (deliveryTracker.ts).
 */
import { Mesh } from './protobufs';
import { PORT } from './codec/ports';
import { RADIO_TX_QUEUE_SIZE } from './codec/radio';
import { backoffDelay, type TimerHandle } from './runtime';
import type { Transport } from './transport';
import type { ClientContext, SendTiming } from './meshClientContext';
import type { DeliveryResult } from './meshClientTypes';
import type { Outgoing } from './outgoing';
import type { SettingsTransaction } from './settingsTransaction';
import { DeliveryTracker } from './deliveryTracker';

export interface SendQueueDeps extends ClientContext {
  readonly transport: Pick<Transport, 'write'>;
  readonly timing: SendTiming;
  /** The client is ready and the link is up: packets may be written. */
  readonly canWrite: () => boolean;
  readonly isLinkUp: () => boolean;
  readonly myNodeNum: () => number;
  readonly settings: Pick<
    SettingsTransaction,
    'openTxn' | 'isRebootPending' | 'writing' | 'commitFailed' | 'ended'
  >;
}

const linkFailure = (reason: 'LINK_LOST' | 'WRITE_FAILED') =>
  ({ status: 'failed', code: 0, reason, problem: 'radio' }) as const;

export class SendQueue {
  private readonly deps: SendQueueDeps;
  private readonly delivery: DeliveryTracker;
  private queue: Outgoing[] = [];
  private radioFree = RADIO_TX_QUEUE_SIZE;
  private pumpTimer?: TimerHandle;
  private lastWriteAt = Number.NEGATIVE_INFINITY;
  private lastTextWriteAt = Number.NEGATIVE_INFINITY;
  private writing = false;
  /** The packet being written now (its write has not settled). */
  private inFlight: Outgoing | undefined;
  /** Link drops so far: a write that spans one learns of it even if the link is back already. */
  private linkLosses = 0;
  /** Writes in a row the link failed (reset by a write that went through, or a new link). */
  private writeFailures = 0;

  constructor(deps: SendQueueDeps) {
    this.deps = deps;
    const { timers, log, emit, myNodeNum, timing } = deps;
    this.delivery = new DeliveryTracker({
      timers,
      log,
      emit,
      myNodeNum,
      ackTimeoutMs: timing.ackTimeoutMs,
      queueStatusTimeoutMs: timing.queueStatusTimeoutMs,
      resume: () => this.pump(),
    });
  }

  /** Packets waiting to be written to the radio. */
  get pendingCount(): number {
    return this.queue.length;
  }

  /** Queues `item` (its payload `size` bytes) and writes it when its turn comes. */
  add(item: Outgoing, size: number): void {
    this.queue.push(item);
    const queued = this.queue.length;
    this.deps.log('tx.queued', { id: item.id, portnum: item.portnum, size, queued });
    this.pump();
  }

  /**
   * Takes back a packet still waiting on the phone to be written (not yet handed to the link): it
   * never goes, and settles as cancelled. False when it is being written or already went.
   */
  withdraw(packetId: number): boolean {
    const index = this.queue.findIndex((i) => i.id === packetId);
    if (index < 0) return false;
    const [item] = this.queue.splice(index, 1) as [Outgoing];
    this.deps.log('tx.withdrawn', { id: item.id });
    this.delivery.finish(item, { status: 'cancelled' });
    return true;
  }

  /** Writes what is queued, when the radio and link can take it. */
  pump(): void {
    if (!this.deps.canWrite() || this.writing || this.pumpTimer !== undefined) return;
    // The radio is about to reboot from a commit: anything written now would be lost with it.
    if (this.deps.settings.isRebootPending) return;
    if (this.queue.length === 0) return;
    if (this.radioFree - this.delivery.unansweredCount <= 0) {
      // Radio TX queue is full: wait for a QueueStatus with free slots. If none
      // comes (the radio only reports on change), probe with one packet later.
      if (this.delivery.unansweredCount === 0) {
        this.pumpTimer = this.deps.timers.setTimeout(() => {
          this.pumpTimer = undefined;
          this.radioFree = Math.max(this.radioFree, 1);
          this.pump();
        }, this.deps.timing.queueFullProbeMs);
      }
      return;
    }
    // Firmware drops a text sent too soon after the last one: let other packets
    // go first, and hold texts (in order) until the window has passed.
    const { pacingMs, textSpacingMs } = this.deps.timing;
    const textWait = this.lastTextWriteAt + textSpacingMs - this.deps.now();
    const index = textWait > 0 ? this.queue.findIndex((i) => i.portnum !== PORT.text) : 0;
    const wait = Math.max(this.lastWriteAt + pacingMs - this.deps.now(), index < 0 ? textWait : 0);
    if (wait > 0) {
      this.pumpTimer = this.deps.timers.setTimeout(() => {
        this.pumpTimer = undefined;
        this.pump();
      }, wait);
      return;
    }
    const [item] = this.queue.splice(index, 1) as [Outgoing];
    this.write(item);
  }

  handleQueueStatus(qs: Mesh.QueueStatus): void {
    this.radioFree = qs.free;
    this.deps.emit('queueStatus', { free: qs.free, maxlen: qs.maxlen });
    this.delivery.queueStatus(qs);
    // Fresh queue info: drop any pending probe/pacing timer and re-evaluate now.
    if (this.pumpTimer !== undefined) {
      this.deps.timers.clearTimeout(this.pumpTimer);
      this.pumpTimer = undefined;
    }
    this.pump();
  }

  /** A Routing ack for `requestId` from `by` (DeliveryTracker.acked). */
  acked(requestId: number, by: number, implicit: boolean): void {
    this.delivery.acked(requestId, by, implicit);
  }

  /** A Routing nak for `requestId`. */
  failed(requestId: number, result: Extract<DeliveryResult, { status: 'failed' }>): void {
    this.delivery.failed(requestId, result);
  }

  /** A new link: its writes start with a clean slate. */
  linkUp(): void {
    this.writeFailures = 0;
  }

  linkLost(): void {
    this.linkLosses++;
    if (this.pumpTimer !== undefined) {
      this.deps.timers.clearTimeout(this.pumpTimer);
      this.pumpTimer = undefined;
    }
    // A settings transaction cut before its commit: the radio holds half of it, unsaved (a
    // reboot drops it). Never send the rest outside the transaction; it all failed.
    const openTxn = this.deps.settings.openTxn;
    if (openTxn !== undefined) this.failTxn(openTxn, 'LINK_LOST');
    this.delivery.linkLost(this.inFlight);
    this.radioFree = RADIO_TX_QUEUE_SIZE;
  }

  /** Settles everything queued or waiting as cancelled (the client is closing). */
  cancelAll(): void {
    for (const item of this.queue) this.delivery.finish(item, { status: 'cancelled' });
    this.delivery.cancelAll();
    this.queue = [];
    if (this.pumpTimer !== undefined) this.deps.timers.clearTimeout(this.pumpTimer);
    this.pumpTimer = undefined;
  }

  /** Writes `item`, the next packet out, to the radio. */
  private write(item: Outgoing): void {
    this.deps.settings.writing(item);
    this.writing = true;
    this.inFlight = item;
    const losses = this.linkLosses;
    this.lastWriteAt = this.deps.now();
    const textBefore = this.lastTextWriteAt;
    if (item.portnum === PORT.text) this.lastTextWriteAt = this.lastWriteAt;
    this.delivery.writing(item);
    this.deps.log('tx.write', { id: item.id, portnum: item.portnum });
    this.deps.transport.write(item.bytes).then(
      () => this.written(item, losses),
      () => this.writeFailed(item, textBefore),
    );
  }

  /** The link took `item` (written while `losses` link drops had happened). */
  private written(item: Outgoing, losses: number): void {
    this.writing = false;
    this.inFlight = undefined;
    this.writeFailures = 0;
    item.markWritten(true);
    this.delivery.written(item, this.linkLosses !== losses);
    this.pump();
  }

  /**
   * The write failed (the link dropped, or a GATT error on a link that stays up). The radio never
   * got it, so it doesn't count against the text limit (`textBefore`: the last text's write).
   */
  private writeFailed(item: Outgoing, textBefore: number): void {
    this.writing = false;
    this.inFlight = undefined;
    this.lastTextWriteAt = textBefore;
    this.delivery.writeFailed(item);
    this.deps.log('tx.writeFailed', { id: item.id });
    if (item.edit === 'commit') this.deps.settings.commitFailed();
    if (item.txn !== undefined) {
      // A settings transaction goes whole or not at all: this part and the rest fail.
      this.delivery.finish(item, linkFailure('WRITE_FAILED'));
      this.failTxn(item.txn, 'WRITE_FAILED');
    } else {
      // Back at the front: it goes first once the link takes writes again.
      this.queue.unshift(item);
    }
    this.retryAfterWriteFailure();
  }

  /**
   * A write the link failed while it stayed up: the queue goes again after a backoff, so a packet
   * waiting (an Ask for a Hand) never waits for other traffic. A dropped link waits for the next
   * handshake instead.
   */
  private retryAfterWriteFailure(): void {
    this.writeFailures++;
    if (!this.deps.isLinkUp() || this.pumpTimer !== undefined) return;
    this.pumpTimer = this.deps.timers.setTimeout(
      () => {
        this.pumpTimer = undefined;
        this.pump();
      },
      backoffDelay(this.writeFailures, this.deps.timing.writeRetry),
    );
  }

  /**
   * A settings transaction that can't finish (the link dropped, or one of its writes failed): every
   * part of it settles as failed and the rest is never written, since outside the transaction it
   * would land on a radio holding only part of it, unsaved. The next settings write starts afresh.
   */
  private failTxn(txn: number, reason: 'LINK_LOST' | 'WRITE_FAILED'): void {
    this.deps.settings.ended(txn);
    const failed = linkFailure(reason);
    this.delivery.cutTxn(txn, failed);
    const cut = (i: Outgoing) => i.txn === txn;
    const rest = this.queue.filter(cut);
    this.queue = this.queue.filter((i) => !cut(i));
    for (const item of rest) this.delivery.finish(item, failed);
    this.deps.log('tx.settingsCut', { dropped: rest.length });
  }
}
