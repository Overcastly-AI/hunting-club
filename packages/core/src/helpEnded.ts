/**
 * Our HelpEnded (docs/SPEC.md "Safety"): when we end our Ask for a Hand ("I'm OK" or check-out),
 * one HelpEnded goes through the safety outbox (now, or once the radio is ready), kept until it
 * goes out. A copy of that request heard still going round afterwards (a relay, or a phone that
 * missed the HelpEnded and keeps it open) sends the same HelpEnded again, under its message id, at
 * most once per `helpEnded.repeatMs`: the CheckOut's repeat (SafetyOutbox.repeat).
 */
import { AppMessageType, randomUint32, type AppMessage, type Unsubscribe } from '@huntclub/mesh';
import { CORE_CONFIG } from './config';
import { unixSeconds, type ResolvedContext } from './context';
import { onEveryCopy } from './receipts';
import type { OutboxMessage, SafetyOutbox } from './safetyOutbox';

type HelpEndedMessage = Extract<OutboxMessage, { type: AppMessageType.HelpEnded }>;

export class HelpEnding {
  /** Our HelpEnded for the request we ended last. */
  private last: HelpEndedMessage | undefined;
  private readonly off: Unsubscribe;

  constructor(
    private readonly ctx: ResolvedContext,
    private readonly outbox: SafetyOutbox,
  ) {
    this.off = onEveryCopy(ctx.client, (message) => this.hear(message));
  }

  /** Tells everyone our request `requestId` ended: one HelpEnded (de-duplicated by its id). */
  send(requestId: number): void {
    const { random, now } = this.ctx;
    this.last = {
      type: AppMessageType.HelpEnded,
      id: randomUint32(random),
      time: unixSeconds(now()),
      ackedId: requestId,
    };
    this.outbox.put(this.last);
  }

  dispose(): void {
    this.off();
  }

  /** Only a copy of the request we ended: one still open is never ended this way. */
  private hear(message: AppMessage): void {
    const { last } = this;
    const ours =
      message.type === AppMessageType.HelpRequest && message.sender === this.ctx.client.myNodeNum;
    if (last && ours && message.id === last.ackedId) {
      this.outbox.repeat(last, CORE_CONFIG.helpEnded.repeatMs);
    }
  }
}
