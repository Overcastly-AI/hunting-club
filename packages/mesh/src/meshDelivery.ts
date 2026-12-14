/**
 * What MeshClient's send queue wrote and is waiting on (MeshClient.ts): the radio's QueueStatus
 * (its TX queue slots), Routing acks and naks, and settings transactions that go whole or not at
 * all. The pump that writes is the layer above (meshSendQueue.ts).
 */
import { Mesh } from './protobufs';
import { RADIO_TX_QUEUE_SIZE } from './codec/radio';
import { PORT } from './codec/ports';
import type { TimerHandle } from './runtime';
import { queueRejection } from './delivery';
import { MeshClientCore, type Outgoing } from './meshClientCore';
import type { DeliveryResult } from './meshClientTypes';

export abstract class MeshDelivery extends MeshClientCore {
  /** The settings transaction whose begin was written and whose commit was not (yet). */
  protected openTxn: number | undefined;
  /** A commit was written: the radio is about to reboot. Cleared by the next config dump. */
  protected rebootPending = false;
  protected rebootTimer?: TimerHandle;
  protected settleWaiters: (() => void)[] = [];

  protected queue: Outgoing[] = [];
  protected awaitingQueueStatus = new Map<number, Outgoing>();
  protected awaitingAck = new Map<number, Outgoing>();
  protected radioFree = RADIO_TX_QUEUE_SIZE;
  protected pumpTimer?: TimerHandle;

  /** Writes what is queued, when the radio and link can take it (meshSendQueue.ts). */
  protected abstract pump(): void;

  /** Packets waiting to be written to the radio. */
  get pendingCount(): number {
    return this.queue.length;
  }

  /**
   * Resolves once the radio has taken the last settings commit: it rebooted and the link came
   * back with a fresh config dump (or no reboot came within REBOOT_SETTLE_MS), and the client is
   * ready. Immediately when no commit is pending.
   */
  settled(): Promise<void> {
    if (this.isSettled) return Promise.resolve();
    return new Promise((resolve) => this.settleWaiters.push(resolve));
  }

  protected get isSettled(): boolean {
    return this.isReady && !this.rebootPending;
  }

  protected checkSettled(): void {
    if (!this.isSettled) return;
    for (const w of this.settleWaiters.splice(0)) w();
  }

  protected handleQueueStatus(qs: Mesh.QueueStatus): void {
    this.radioFree = qs.free;
    this.emit('queueStatus', { free: qs.free, maxlen: qs.maxlen });
    const item = this.awaitingQueueStatus.get(qs.meshPacketId);
    if (item) {
      this.awaitingQueueStatus.delete(item.id);
      if (item.timer !== undefined) this.timers.clearTimeout(item.timer);
      item.timer = undefined;
      if (qs.res !== 0) {
        const failed = queueRejection(qs.res);
        this.log('tx.rejected', { id: item.id, code: qs.res });
        this.finish(item, { status: 'failed', ...failed });
        this.emit('nak', { packetId: item.id, ...failed });
      } else {
        this.onAccepted(item);
      }
    }
    // Fresh queue info: drop any pending probe/pacing timer and re-evaluate now.
    if (this.pumpTimer !== undefined) {
      this.timers.clearTimeout(this.pumpTimer);
      this.pumpTimer = undefined;
    }
    this.pump();
  }

  /**
   * A settings transaction that can't finish (the link dropped, or one of its writes failed): every
   * part of it settles as failed and the rest is never written, since outside the transaction it
   * would land on a radio holding only part of it, unsaved. The next settings write starts afresh.
   */
  protected failTxn(txn: number, reason: 'LINK_LOST' | 'WRITE_FAILED'): void {
    if (this.openTxn === txn) this.openTxn = undefined;
    const failed = { status: 'failed', code: 0, reason, problem: 'radio' } as const;
    const cut = (i: Outgoing) => i.txn === txn;
    for (const item of [...this.awaitingQueueStatus.values(), ...this.awaitingAck.values()]) {
      if (cut(item)) this.finish(item, failed);
    }
    const rest = this.queue.filter(cut);
    this.queue = this.queue.filter((i) => !cut(i));
    for (const item of rest) this.finish(item, failed);
    this.log('tx.settingsCut', { dropped: rest.length });
  }

  /**
   * A packet the link wrote to the radio before it dropped, so no QueueStatus will come: it made
   * it into the radio's mesh queue (firmware drops only its BLE queues), so it is accepted. An
   * admin request to our radio settles as sent, since its Routing reply never comes either.
   */
  protected acceptWritten(item: Outgoing): void {
    this.awaitingQueueStatus.delete(item.id);
    if (item.timer !== undefined) this.timers.clearTimeout(item.timer);
    item.timer = undefined;
    if (item.portnum === PORT.admin && item.to === this._myNodeNum) {
      this.finish(item, { status: 'sent' });
    } else {
      this.onAccepted(item);
    }
  }

  protected onAccepted(item: Outgoing): void {
    if (!item.wantAck) {
      this.finish(item, { status: 'sent' });
      return;
    }
    this.awaitingAck.set(item.id, item);
    item.timer = this.timers.setTimeout(() => {
      item.timer = undefined;
      this.log('tx.ackTimeout', { id: item.id });
      this.finish(item, { status: 'timeout' });
    }, this.ackTimeoutMs);
  }

  protected finish(item: Outgoing, result: DeliveryResult): void {
    if (item.timer !== undefined) this.timers.clearTimeout(item.timer);
    item.timer = undefined;
    this.awaitingAck.delete(item.id);
    this.awaitingQueueStatus.delete(item.id);
    item.resolve(result);
  }

  protected cancelAll(): void {
    for (const item of [
      ...this.queue,
      ...this.awaitingQueueStatus.values(),
      ...this.awaitingAck.values(),
    ]) {
      this.finish(item, { status: 'cancelled' });
    }
    this.queue = [];
    if (this.pumpTimer !== undefined) this.timers.clearTimeout(this.pumpTimer);
    this.pumpTimer = undefined;
  }
}
