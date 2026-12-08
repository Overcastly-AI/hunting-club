/**
 * The one retry schedule for mesh messages that must arrive (docs/SPEC.md "Safety"): an Ask for a
 * Hand (HelpRequester) and an answer to one (HelpInbox). Copies go out with exponential backoff and
 * jitter to protect shared airtime: a copy is skipped while the previous one is still waiting in
 * the radio queue (or, for a resend under the same packet id, has not settled yet), and the delay
 * doubles again when the radio reports a duty-cycle or rate limit. It never stops on its own: the
 * owner calls `stop()` when the message got through (a Receipt, an answer, the radio's ack) or no
 * longer matters.
 */
import { backoffDelay, Protobufs, type DeliveryResult, type SendHandle } from '@huntclub/mesh';
import { randomFraction, type ResolvedContext } from './context';
import { CORE_CONFIG, type CoreConfig } from './config';

export type HelpRetrySchedule = CoreConfig['help'];

/** Delay before retry number `attempt` (1 = first retry), without jitter. */
export function helpRetryDelay(attempt: number, s: HelpRetrySchedule = CORE_CONFIG.help): number {
  return backoffDelay(attempt, s);
}

/** Radio errors that mean "too much airtime": back off harder. */
const AIRTIME_ERRORS: readonly number[] = [
  Protobufs.Mesh.Routing_Error.DUTY_CYCLE_LIMIT,
  Protobufs.Mesh.Routing_Error.RATE_LIMIT_EXCEEDED,
];

export interface RetryHooks {
  /** Puts one copy on the radio. */
  send: () => SendHandle;
  /** A copy went to the radio; `attempts` counts every copy so far. */
  sent?: (attempts: number) => void;
  /** The radio's result for the latest copy. */
  settled?: (result: DeliveryResult) => void;
}

export class Retrier {
  private timer: unknown;
  private lastSend: Promise<DeliveryResult> | undefined;
  private lastSendSettled = true;
  private airtimePenalty = 0;
  private running = false;
  /** Copies sent so far. */
  attempts = 0;

  constructor(
    private readonly ctx: ResolvedContext,
    private readonly schedule: HelpRetrySchedule,
    private readonly hooks: RetryHooks,
  ) {}

  get active(): boolean {
    return this.running;
  }

  /** Sends a copy now (counting on from `attempts` already sent) and retries until `stop()`. */
  start(attempts = 0): void {
    this.clearTimer();
    this.attempts = attempts;
    this.airtimePenalty = 0;
    this.running = true;
    this.sendCopy();
  }

  stop(): void {
    this.running = false;
    this.clearTimer();
  }

  private sendCopy(): void {
    if (!this.running) return;
    // Airtime: don't pile copies into the radio queue.
    if (this.lastSendSettled) {
      let handle: SendHandle;
      try {
        handle = this.hooks.send();
      } catch {
        // Not handed to the radio (the link dropped mid-write, say): the next copy tries again.
        // A throw here would end the retries, or close the app from a timer.
        this.scheduleNext();
        return;
      }
      this.attempts++;
      this.lastSendSettled = false;
      const p = handle.result;
      this.lastSend = p;
      void p.then((r) => {
        if (this.lastSend !== p) return;
        this.lastSendSettled = true;
        if (r.status === 'acked' || r.status === 'sent') this.airtimePenalty = 0;
        if (r.status === 'failed' && AIRTIME_ERRORS.includes(r.code)) {
          // The radio is out of airtime: push the pending retry further out.
          this.airtimePenalty++;
          if (this.timer !== undefined && this.running) {
            this.clearTimer();
            this.scheduleNext();
          }
        }
        this.hooks.settled?.(r);
      });
      this.hooks.sent?.(this.attempts);
    }
    this.scheduleNext();
  }

  private scheduleNext(): void {
    if (!this.running) return;
    const base =
      helpRetryDelay(Math.max(1, this.attempts), this.schedule) * 2 ** this.airtimePenalty;
    const jitter = (randomFraction(this.ctx.random) * 2 - 1) * this.schedule.jitter;
    const delay = Math.round(Math.min(base, this.schedule.maxMs * 2) * (1 + jitter));
    this.timer = this.ctx.timers.setTimeout(() => {
      this.timer = undefined;
      this.sendCopy();
    }, delay);
  }

  private clearTimer(): void {
    if (this.timer !== undefined) this.ctx.timers.clearTimeout(this.timer);
    this.timer = undefined;
  }
}
