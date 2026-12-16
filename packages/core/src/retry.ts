/**
 * The one retry schedule for mesh messages that must arrive (docs/SPEC.md "Safety"): an Ask for a
 * Hand (HelpRequester) and an answer to one (HelpInbox). A copy counts once it left the phone (the
 * link handed it to the radio), never while it waits for the link. Copies go out with exponential
 * backoff and jitter to protect shared airtime: a copy is skipped while the previous one is still
 * waiting in the radio queue (or, for a resend under the same packet id, has not settled yet), and
 * the delay doubles again when the radio reports a duty-cycle or rate limit. A radio event past the
 * due time sends the copy too (followWakes). It never stops on its own: the owner calls `stop()`
 * when the message got through (a Receipt, an answer, the radio's ack) or no longer matters.
 */
import {
  backoffDelay,
  Protobufs,
  type DeliveryResult,
  type SendHandle,
  type Unsubscribe,
} from '@huntclub/mesh';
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
  /** A copy left the phone (the link handed it to the radio); `attempts` counts each so far. */
  sent?: (attempts: number) => void;
  /** The radio's result for the latest copy. */
  settled?: (result: DeliveryResult) => void;
}

/**
 * What the radio tells us on its own (a packet heard, the radio's queue, the link), each a moment
 * the app runs: on iOS, suspended in the background, a Bluetooth event is all that wakes it, and a
 * JavaScript timer that fell due meanwhile may not have fired.
 */
const WAKE_EVENTS = ['heard', 'queueStatus', 'linkStatus'] as const;

export class Retrier {
  private timer: unknown;
  /** When the pending timer is due (ms, `ctx.now`). */
  private dueAt = 0;
  /** The latest copy of this run (none yet, or a new run started). */
  private lastSend: SendHandle | undefined;
  private lastSendSettled = true;
  /** The latest copy left the phone and was counted. */
  private lastSendCounted = false;
  private airtimePenalty = 0;
  private running = false;
  private offWakes: Unsubscribe[] = [];
  /** Copies that left the phone so far. */
  attempts = 0;

  constructor(
    private readonly ctx: ResolvedContext,
    private readonly schedule: HelpRetrySchedule,
    private readonly hooks: RetryHooks,
  ) {}

  get active(): boolean {
    return this.running;
  }

  /**
   * Sends a copy now (counting on from `attempts` already sent) and retries until `stop()`. A new
   * run: a copy of an earlier one never holds back this one's first copy.
   */
  start(attempts = 0): void {
    this.clearTimer();
    this.attempts = attempts;
    this.airtimePenalty = 0;
    this.lastSend = undefined;
    this.lastSendSettled = true;
    this.lastSendCounted = false;
    this.running = true;
    this.followWakes();
    this.sendCopy();
  }

  /**
   * Stops retrying. A copy still waiting on the phone (the link down) is taken back, so nothing
   * goes after the owner stopped; one the link is writing now can't be, and counts as sent.
   */
  stop(): void {
    this.running = false;
    this.clearTimer();
    this.offWakes.forEach((off) => off());
    this.offWakes = [];
    const last = this.lastSend;
    if (!last || this.lastSendSettled || this.lastSendCounted) return;
    if (!this.ctx.client.withdraw(last.id)) this.count(last);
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
      this.lastSendSettled = false;
      this.lastSendCounted = false;
      this.lastSend = handle;
      // Counted once it leaves the phone: one queued while the link is down has not gone anywhere.
      void handle.written.then((written) => {
        if (written) this.count(handle);
      });
      void handle.result.then((r) => this.onSettled(handle, r));
    }
    this.scheduleNext();
  }

  /** `handle`, this run's latest copy, left the phone. */
  private count(handle: SendHandle): void {
    if (this.lastSend !== handle || this.lastSendCounted) return;
    this.lastSendCounted = true;
    this.attempts++;
    this.hooks.sent?.(this.attempts);
  }

  private onSettled(handle: SendHandle, r: DeliveryResult): void {
    if (this.lastSend !== handle) return;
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
  }

  private scheduleNext(): void {
    if (!this.running) return;
    const base =
      helpRetryDelay(Math.max(1, this.attempts), this.schedule) * 2 ** this.airtimePenalty;
    const jitter = (randomFraction(this.ctx.random) * 2 - 1) * this.schedule.jitter;
    const delay = Math.round(Math.min(base, this.schedule.maxMs * 2) * (1 + jitter));
    this.dueAt = this.ctx.now() + delay;
    this.timer = this.ctx.timers.setTimeout(() => {
      this.timer = undefined;
      this.sendCopy();
    }, delay);
  }

  /** While running, a radio event past the due time sends the copy its timer would have. */
  private followWakes(): void {
    if (this.offWakes.length) return;
    const { client } = this.ctx;
    this.offWakes = WAKE_EVENTS.map((event) => client.on(event, () => this.sendIfDue()));
  }

  private sendIfDue(): void {
    if (!this.running || this.timer === undefined || this.ctx.now() < this.dueAt) return;
    this.clearTimer();
    this.sendCopy();
  }

  private clearTimer(): void {
    if (this.timer !== undefined) this.ctx.timers.clearTimeout(this.timer);
    this.timer = undefined;
  }
}
