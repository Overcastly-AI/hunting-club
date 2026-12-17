/**
 * What the send queue (sendQueue.ts) wrote and is waiting on: the radio's QueueStatus for each
 * write, then a Routing ack or nak for what asked for one. It settles each packet's SendHandle.
 */
import { Mesh } from './protobufs';
import { PORT } from './codec/ports';
import { isRemoteDirect } from './codec/radio';
import { queueRejection } from './delivery';
import type { ClientContext } from './meshClientContext';
import type { DeliveryResult } from './meshClientTypes';
import type { Outgoing } from './outgoing';

export interface DeliveryTrackerDeps extends Pick<ClientContext, 'timers' | 'log' | 'emit'> {
  readonly ackTimeoutMs: number;
  readonly queueStatusTimeoutMs: number;
  readonly myNodeNum: () => number;
  /** A packet was taken without a QueueStatus: the queue may go on. */
  readonly resume: () => void;
}

type Failed = Extract<DeliveryResult, { status: 'failed' }>;

export class DeliveryTracker {
  private readonly deps: DeliveryTrackerDeps;
  /** Written, waiting for the radio's QueueStatus. */
  private readonly awaitingQueueStatus = new Map<number, Outgoing>();
  /** Taken by the radio, waiting for a Routing ack or nak. */
  private readonly awaitingAck = new Map<number, Outgoing>();

  constructor(deps: DeliveryTrackerDeps) {
    this.deps = deps;
  }

  /** Writes the radio has not answered with a QueueStatus yet (each holds a TX queue slot). */
  get unansweredCount(): number {
    return this.awaitingQueueStatus.size;
  }

  /** `item` is being written. */
  writing(item: Outgoing): void {
    this.awaitingQueueStatus.set(item.id, item);
  }

  /**
   * The link took `item`. Written as the link dropped (`linkDropped`; a commit's reboot can drop
   * it and bring it back first): accepted. Else, older firmware may send no QueueStatus.
   */
  written(item: Outgoing, linkDropped: boolean): void {
    if (linkDropped && this.awaitingQueueStatus.has(item.id)) {
      this.acceptWritten(item);
    } else if (this.awaitingQueueStatus.has(item.id) && item.timer === undefined) {
      item.timer = this.deps.timers.setTimeout(() => {
        item.timer = undefined;
        if (!this.awaitingQueueStatus.delete(item.id)) return;
        // Older firmware may not send QueueStatus: assume accepted.
        this.onAccepted(item);
        this.deps.resume();
      }, this.deps.queueStatusTimeoutMs);
    }
  }

  /** The write of `item` failed: the radio never got it. */
  writeFailed(item: Outgoing): void {
    this.awaitingQueueStatus.delete(item.id);
  }

  /** The radio's QueueStatus for one of our writes: taken, or rejected. */
  queueStatus(qs: Mesh.QueueStatus): void {
    const item = this.awaitingQueueStatus.get(qs.meshPacketId);
    if (!item) return;
    // The radio answered for it, so it has it (even if the write's own callback is still due).
    item.markWritten(true);
    this.awaitingQueueStatus.delete(item.id);
    if (item.timer !== undefined) this.deps.timers.clearTimeout(item.timer);
    item.timer = undefined;
    if (qs.res !== 0) {
      const failed = queueRejection(qs.res);
      this.deps.log('tx.rejected', { id: item.id, code: qs.res });
      this.finish(item, { status: 'failed', ...failed });
      this.deps.emit('nak', { packetId: item.id, ...failed });
    } else {
      this.onAccepted(item);
    }
  }

  /**
   * A Routing ack for `requestId` from `by`. A direct message to another node is delivered only
   * when that node acks it: our radio also reports an implicit ack when it hears a relay pass the
   * message on, and an ack from any other node is not the destination's, so it keeps waiting.
   */
  acked(requestId: number, by: number, implicit: boolean): void {
    const item = this.awaiting(requestId);
    if (!item) return;
    if (isRemoteDirect(item.to, this.deps.myNodeNum()) && by !== item.to) return;
    this.finish(item, { status: 'acked', by, implicit });
  }

  /** A Routing nak for `requestId`. */
  failed(requestId: number, result: Failed): void {
    const item = this.awaiting(requestId);
    if (item) this.finish(item, result);
  }

  /**
   * The link dropped. Written before the drop: accepted. One still being written (`inFlight`) is
   * left to its write: back in the queue if it fails, accepted if it went through (never reported
   * sent before then). Admin requests our radio took earlier, whose Routing reply never came (a
   * commit drops the link at once): the radio has them.
   */
  linkLost(inFlight: Outgoing | undefined): void {
    for (const item of [...this.awaitingQueueStatus.values()]) {
      if (item !== inFlight) this.acceptWritten(item);
    }
    for (const item of [...this.awaitingAck.values()]) {
      if (this.isLocalAdmin(item)) this.finish(item, { status: 'sent' });
    }
  }

  /** Settles every written part of settings transaction `txn` with `failed`. */
  cutTxn(txn: number, failed: Failed): void {
    for (const item of [...this.awaitingQueueStatus.values(), ...this.awaitingAck.values()]) {
      if (item.txn === txn) this.finish(item, failed);
    }
  }

  /** Settles everything written and unanswered as cancelled. */
  cancelAll(): void {
    for (const item of [...this.awaitingQueueStatus.values(), ...this.awaitingAck.values()]) {
      this.finish(item, { status: 'cancelled' });
    }
  }

  finish(item: Outgoing, result: DeliveryResult): void {
    if (item.timer !== undefined) this.deps.timers.clearTimeout(item.timer);
    item.timer = undefined;
    this.awaitingAck.delete(item.id);
    this.awaitingQueueStatus.delete(item.id);
    // Settled before the link took it (cancelled, or part of a failed settings transaction); a
    // packet already written stays written.
    item.markWritten(false);
    item.resolve(result);
  }

  private awaiting(requestId: number): Outgoing | undefined {
    return this.awaitingAck.get(requestId) ?? this.awaitingQueueStatus.get(requestId);
  }

  private isLocalAdmin(item: Outgoing): boolean {
    return item.portnum === PORT.admin && item.to === this.deps.myNodeNum();
  }

  /**
   * A packet the link wrote to the radio before it dropped, so no QueueStatus will come: it made
   * it into the radio's mesh queue (firmware drops only its BLE queues), so it is accepted. An
   * admin request to our radio settles as sent, since its Routing reply never comes either.
   */
  private acceptWritten(item: Outgoing): void {
    item.markWritten(true);
    this.awaitingQueueStatus.delete(item.id);
    if (item.timer !== undefined) this.deps.timers.clearTimeout(item.timer);
    item.timer = undefined;
    if (this.isLocalAdmin(item)) this.finish(item, { status: 'sent' });
    else this.onAccepted(item);
  }

  private onAccepted(item: Outgoing): void {
    if (!item.wantAck) {
      this.finish(item, { status: 'sent' });
      return;
    }
    this.awaitingAck.set(item.id, item);
    item.timer = this.deps.timers.setTimeout(() => {
      item.timer = undefined;
      this.deps.log('tx.ackTimeout', { id: item.id });
      this.finish(item, { status: 'timeout' });
    }, this.deps.ackTimeoutMs);
  }
}
