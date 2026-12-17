/**
 * Our HelpEnded (docs/SPEC.md "Safety"): when we end our Ask for a Hand ("I'm OK" or check-out),
 * one HelpEnded goes through the safety outbox (now, or once the radio is ready), kept until it
 * goes out. A copy of that request heard still going round afterwards (a relay, or a phone that
 * missed the HelpEnded and keeps it open) sends the same HelpEnded again, under its message id, at
 * most once per `helpEnded.repeatMs`: the CheckOut's repeat (SafetyOutbox.repeat).
 *
 * The last one is kept on the phone (EndedHelp, core's SafetyKeeper), so a copy heard after a
 * relaunch is answered too, until the request is older than one outing (`checkIn.sameOutingMs`):
 * a copy of it still going round by then is not expected, and nothing is kept for ever.
 */
import { AppMessageType, randomUint32, type AppMessage, type Unsubscribe } from '@huntclub/mesh';
import { CORE_CONFIG } from './config';
import { unixSeconds, type ResolvedContext } from './context';
import { onEveryCopy } from './receipts';
import type { OutboxMessage, SafetyOutbox } from './safetyOutbox';

export type HelpEndedMessage = Extract<OutboxMessage, { type: AppMessageType.HelpEnded }>;

/** Our HelpEnded for the request we ended last, and when that request started (ms). */
export interface EndedHelp {
  message: HelpEndedMessage;
  startedAt: number;
}

export class HelpEnding {
  /** Our HelpEnded for the request we ended last. */
  private last: EndedHelp | undefined;
  private readonly off: Unsubscribe;

  constructor(
    private readonly ctx: ResolvedContext,
    private readonly outbox: SafetyOutbox,
  ) {
    this.off = onEveryCopy(ctx.client, (message) => this.hear(message));
  }

  /** The one to keep on the phone (core's SafetyKeeper), while a late copy may still be heard. */
  get kept(): EndedHelp | undefined {
    const { last } = this;
    if (!last || this.ctx.now() - last.startedAt >= CORE_CONFIG.checkIn.sameOutingMs) return;
    return { message: { ...last.message }, startedAt: last.startedAt };
  }

  /** Takes back the one kept before a relaunch or a new radio link; one ended since is newer. */
  restore(kept: EndedHelp): void {
    this.last ??= { message: { ...kept.message }, startedAt: kept.startedAt };
  }

  /**
   * Tells everyone our request `requestId`, started at `startedAt` (ms), ended: one HelpEnded
   * (de-duplicated by its id).
   */
  send(requestId: number, startedAt: number): void {
    const { random, now } = this.ctx;
    const message: HelpEndedMessage = {
      type: AppMessageType.HelpEnded,
      id: randomUint32(random),
      time: unixSeconds(now()),
      ackedId: requestId,
    };
    this.last = { message, startedAt };
    this.outbox.put(message);
  }

  dispose(): void {
    this.off();
  }

  /** Only a copy of the request we ended: one still open is never ended this way. */
  private hear(message: AppMessage): void {
    const ours =
      message.type === AppMessageType.HelpRequest && message.sender === this.ctx.client.myNodeNum;
    if (!ours) return;
    const last = this.kept;
    if (last && message.id === last.message.ackedId) {
      this.outbox.repeat(last.message, CORE_CONFIG.helpEnded.repeatMs);
    }
  }
}
