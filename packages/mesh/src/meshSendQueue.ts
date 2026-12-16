/**
 * MeshClient's send queue (MeshClient.ts): it respects the radio's TX queue (QueueStatus,
 * RADIO_TX_QUEUE_SIZE slots), paces writes (~200 ms apart, texts further apart for the firmware's
 * rate limit), and holds writes while a settings commit reboots the radio.
 */
import { PORT } from './codec/ports';
import {
  BROADCAST_ADDR,
  encodeToRadio,
  buildDataPacket,
  usableHopLimit,
  type DataPacketInit,
} from './codec/radio';
import { randomUint32 } from './random';
import { backoffDelay } from './runtime';
import type { Outgoing } from './meshClientCore';
import { REBOOT_SETTLE_MS, type DeliveryResult, type SendHandle } from './meshClientTypes';
import { MeshDelivery } from './meshDelivery';

export abstract class MeshSendQueue extends MeshDelivery {
  protected lastWriteAt = Number.NEGATIVE_INFINITY;
  protected lastTextWriteAt = Number.NEGATIVE_INFINITY;
  protected writing = false;
  /** The packet being written now (its write has not settled). */
  protected inFlight: Outgoing | undefined;
  /** Link drops so far: a write that spans one learns of it even if the link is back already. */
  protected linkLosses = 0;
  /** Writes in a row the link failed (reset by a write that went through, or a new link). */
  protected writeFailures = 0;

  protected clearReboot(): void {
    if (this.rebootTimer !== undefined) this.timers.clearTimeout(this.rebootTimer);
    this.rebootTimer = undefined;
    if (!this.rebootPending) return;
    this.rebootPending = false;
    this.checkSettled();
    this.pump();
  }

  /** Low-level send. A random packet id is chosen unless one is given. */
  sendPacket(
    init: Omit<DataPacketInit, 'id'> & {
      id?: number;
      /** Settle on a Routing reply even without want_ack (local admin requests answer with one). */
      awaitRouting?: boolean;
      /** Part of a settings transaction (sendAdminMessages). */
      edit?: { txn: number; edit?: 'begin' | 'commit' };
    },
  ): SendHandle {
    const { awaitRouting, edit, ...packetInit } = init;
    const id = init.id ?? randomUint32(this.random);
    const to = (init.to ?? BROADCAST_ADDR) >>> 0;
    // As the stock apps do: the hop limit set on our radio (the group's, from the hunt radio profile).
    const hopLimit = init.hopLimit ?? usableHopLimit(this.config.lora?.hopLimit);
    const packet = buildDataPacket({ ...packetInit, id, to, hopLimit }, this._myNodeNum);
    const bytes = encodeToRadio({ payloadVariant: { case: 'packet', value: packet } });
    let resolve!: (r: DeliveryResult) => void;
    const result = new Promise<DeliveryResult>((r) => (resolve = r));
    let markWritten!: (w: boolean) => void;
    const written = new Promise<boolean>((r) => (markWritten = r));
    const item: Outgoing = {
      id,
      to,
      bytes,
      wantAck: (init.wantAck ?? false) || (awaitRouting ?? false),
      portnum: Number(init.portnum),
      resolve,
      markWritten,
      ...(edit ? { txn: edit.txn, ...(edit.edit ? { edit: edit.edit } : {}) } : {}),
    };
    this.queue.push(item);
    this.log('tx.queued', {
      id,
      portnum: item.portnum,
      size: init.payload.length,
      queued: this.queue.length,
    });
    this.pump();
    return { id, result, written };
  }

  /**
   * A write the link failed while it stayed up: the queue goes again after a backoff, so a packet
   * waiting (an Ask for a Hand) never waits for other traffic. A dropped link waits for the next
   * handshake instead.
   */
  protected retryAfterWriteFailure(): void {
    this.writeFailures++;
    if (!this.linkUp || this.pumpTimer !== undefined) return;
    this.pumpTimer = this.timers.setTimeout(
      () => {
        this.pumpTimer = undefined;
        this.pump();
      },
      backoffDelay(this.writeFailures, this.writeRetry),
    );
  }

  protected override pump(): void {
    if (this._state !== 'ready' || !this.linkUp || this.writing || this.pumpTimer !== undefined)
      return;
    // The radio is about to reboot from a commit: anything written now would be lost with it.
    if (this.rebootPending) return;
    if (this.queue.length === 0) return;
    if (this.radioFree - this.awaitingQueueStatus.size <= 0) {
      // Radio TX queue is full: wait for a QueueStatus with free slots. If none
      // comes (the radio only reports on change), probe with one packet later.
      if (this.awaitingQueueStatus.size === 0) {
        this.pumpTimer = this.timers.setTimeout(() => {
          this.pumpTimer = undefined;
          this.radioFree = Math.max(this.radioFree, 1);
          this.pump();
        }, this.queueFullProbeMs);
      }
      return;
    }
    // Firmware drops a text sent too soon after the last one: let other packets
    // go first, and hold texts (in order) until the window has passed.
    const textWait = this.lastTextWriteAt + this.textSpacingMs - this.now();
    const index = textWait > 0 ? this.queue.findIndex((i) => i.portnum !== PORT.text) : 0;
    const wait = Math.max(this.lastWriteAt + this.pacingMs - this.now(), index < 0 ? textWait : 0);
    if (wait > 0) {
      this.pumpTimer = this.timers.setTimeout(() => {
        this.pumpTimer = undefined;
        this.pump();
      }, wait);
      return;
    }
    const [item] = this.queue.splice(index, 1) as [Outgoing];
    this.write(item);
  }

  /** Writes `item`, the next packet out, to the radio. */
  private write(item: Outgoing): void {
    if (item.edit === 'begin') this.openTxn = item.txn;
    if (item.edit === 'commit') {
      this.openTxn = undefined;
      this.rebootPending = true;
      this.rebootTimer = this.timers.setTimeout(() => {
        this.rebootTimer = undefined;
        this.log('radio.noReboot');
        this.clearReboot();
      }, REBOOT_SETTLE_MS);
    }
    this.writing = true;
    this.inFlight = item;
    const losses = this.linkLosses;
    this.lastWriteAt = this.now();
    const textBefore = this.lastTextWriteAt;
    if (item.portnum === PORT.text) this.lastTextWriteAt = this.lastWriteAt;
    this.awaitingQueueStatus.set(item.id, item);
    this.log('tx.write', { id: item.id, portnum: item.portnum });
    this.transport.write(item.bytes).then(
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
    if (this.linkLosses !== losses && this.awaitingQueueStatus.has(item.id)) {
      // Written as the link dropped (a commit's reboot can drop it and bring it back first).
      this.acceptWritten(item);
    } else if (this.awaitingQueueStatus.has(item.id) && item.timer === undefined) {
      item.timer = this.timers.setTimeout(() => {
        item.timer = undefined;
        if (!this.awaitingQueueStatus.delete(item.id)) return;
        // Older firmware may not send QueueStatus: assume accepted.
        this.onAccepted(item);
        this.pump();
      }, this.queueStatusTimeoutMs);
    }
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
    this.awaitingQueueStatus.delete(item.id);
    this.log('tx.writeFailed', { id: item.id });
    if (item.edit === 'commit') {
      // The radio never got the commit: no reboot is coming.
      this.rebootPending = false;
      if (this.rebootTimer !== undefined) this.timers.clearTimeout(this.rebootTimer);
      this.rebootTimer = undefined;
      this.checkSettled();
    }
    if (item.txn !== undefined) {
      // A settings transaction goes whole or not at all: this part and the rest fail.
      this.finish(item, {
        status: 'failed',
        code: 0,
        reason: 'WRITE_FAILED',
        problem: 'radio',
      });
      this.failTxn(item.txn, 'WRITE_FAILED');
    } else {
      // Back at the front: it goes first once the link takes writes again.
      this.queue.unshift(item);
    }
    this.retryAfterWriteFailure();
  }
}
