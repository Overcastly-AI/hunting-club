/**
 * Our own deadline, as OverdueMonitor (overdue.ts) watches it: at the deadline the "Still out?"
 * prompt comes up; unanswered for `selfPromptMinutes`, our OverdueAlert goes, once the radio knows
 * our node number (until then the prompt stays up, still answerable). Extending or checking out
 * clears it. A prompt that was up before a relaunch keeps its alert time.
 */
import type { LatLon } from '@huntclub/mesh';
import { SUN } from '@huntclub/shared';
import { MINUTE_MS } from './config';
import type { OpenCheckIn } from './openCheckIn';
import type { AlertSender } from './overdueAlerts';
import type { OverdueContext } from './overdueContext';
import type { OverdueRecord } from './overdueRecord';
import { overdueAt, type SelfPromptEvent } from './overdueRules';
import { keyOf, sameDeadline, selfKeyOf, type SelfPrompt } from './overdueKeys';

/** What the watch on our own deadline runs on. */
export interface SelfOverdueDeps extends OverdueContext {
  readonly record: Pick<OverdueRecord, 'isHandled' | 'markRaised' | 'markAlerted' | 'raise'>;
  readonly alerts: Pick<AlertSender, 'send' | 'locate' | 'sunPlace'>;
}

export class SelfOverdue {
  private prompt: SelfPrompt | null = null;
  /**
   * Where our current check-in's sunset is read (its first known place, kept for that check-in):
   * a new fix or the radio linking never nudges our deadline by seconds.
   */
  private sunPlace: { checkedInAt: number; place: LatLon } | undefined;
  /** A prompt that was up before a relaunch (restore): it keeps its alert time. */
  private restoredPrompt: SelfPromptEvent | null = null;

  constructor(private readonly deps: SelfOverdueDeps) {}

  /** Our "Still out?" prompt while it is up (as last sent in 'selfPrompt'), else null. */
  get current(): SelfPromptEvent | null {
    const prompt = this.prompt;
    return prompt ? { overdueAt: prompt.overdueAt, alertAt: prompt.alertAt } : null;
  }

  /** Whether the prompt is up. */
  get isUp(): boolean {
    return this.prompt !== null;
  }

  /** A prompt that was up before a relaunch comes back with its alert time (unless one is up). */
  restore(prompt: SelfPromptEvent | null): void {
    if (!this.prompt && prompt) this.restoredPrompt = prompt;
  }

  /** Our deadline for `mine` (ms), if computable. */
  deadlineFor(mine: OpenCheckIn): number | undefined {
    const { opts, config } = this.deps;
    const place = this.sunPlaceFor(mine);
    return place
      ? overdueAt(mine.checkedInAt, place, config().graceMinutes, opts.sun ?? SUN, mine.until)
      : mine.until;
  }

  /** Raises, clears or alerts our prompt as of `t`. */
  check(t: number): void {
    const { opts, ctx, config, emit, changed } = this.deps;
    const mine = opts.checkIns.current;
    if (!mine) {
      if (this.prompt) this.clear('checkedOut');
      return;
    }
    const due = this.deadlineFor(mine);
    const key = selfKeyOf(mine);
    if (this.prompt && !sameDeadline(this.prompt, key, due)) this.clear('extended');
    // Unanswered past its alert time, waiting for the radio: the alert goes once it is linked.
    if (this.prompt) {
      if (this.prompt.timer === undefined) this.alert();
      return;
    }
    if (due === undefined || t < due || this.handled(key, due)) return;
    // The prompt that was up before a relaunch keeps its time: no extra minutes unanswered.
    const kept = this.restoredPrompt;
    const restored = kept && Math.abs(kept.overdueAt - due) < MINUTE_MS ? kept : null;
    this.restoredPrompt = null;
    const alertAt = restored?.alertAt ?? t + config().selfPromptMinutes * MINUTE_MS;
    const prompt: SelfPrompt = { key, overdueAt: due, alertAt, timer: undefined };
    prompt.timer = ctx.timers.setTimeout(
      () => {
        prompt.timer = undefined;
        this.alert();
      },
      Math.max(0, alertAt - t),
    );
    this.prompt = prompt;
    emit('selfPrompt', { overdueAt: due, alertAt });
    changed();
  }

  /**
   * Takes the prompt down. Stopping (no reason) is not an answer: what is kept still says the
   * prompt is up.
   */
  clear(reason?: 'extended' | 'checkedOut'): void {
    if (!this.prompt) return;
    if (this.prompt.timer !== undefined) this.deps.ctx.timers.clearTimeout(this.prompt.timer);
    this.prompt = null;
    if (!reason) return;
    this.deps.emit('selfPromptCleared', { reason });
    this.deps.changed();
  }

  /** Our deadline `key` (at `due`) was prompted, raised or alerted already. */
  private handled(key: string, due: number): boolean {
    const { record, ctx } = this.deps;
    if (record.isHandled(key)) return true;
    // As kept by an earlier version, by node number and deadline.
    const me = ctx.client.myNodeNum;
    const old = me ? keyOf(me, due) : undefined;
    return old !== undefined && record.isHandled(old);
  }

  /**
   * Our prompt went unanswered: the OverdueAlert goes, once the radio knows our node number. Until
   * then the prompt stays up (kept, so a relaunch keeps its alert time) and can still be answered.
   */
  private alert(): void {
    const { ctx, opts, record, alerts, changed } = this.deps;
    const p = this.prompt;
    const me = ctx.client.myNodeNum;
    if (!p || p.timer !== undefined || !me) return;
    this.prompt = null;
    const still = opts.checkIns.current;
    if (still && sameDeadline(p, selfKeyOf(still), this.deadlineFor(still))) {
      record.markRaised(p.key);
      record.markAlerted(p.key);
      record.raise(me, still.messageId, p.overdueAt, true, 'detected');
      const place = still.placement.pin ?? alerts.locate(me, { startedAt: still.checkedInAt });
      alerts.send(me, still.messageId, keyOf(me, p.overdueAt), place);
    }
    changed();
  }

  /**
   * Where to read our sunset: the check-in's pin, else the first place known for this check-in
   * (the radio's position, else the phone's own fix), kept so the deadline stays put.
   */
  private sunPlaceFor(mine: OpenCheckIn): LatLon | undefined {
    if (mine.placement.pin) return mine.placement.pin;
    const kept = this.sunPlace;
    if (kept?.checkedInAt === mine.checkedInAt) return kept.place;
    const me = this.deps.ctx.client.myNodeNum;
    const place = (me ? this.deps.alerts.sunPlace(me) : undefined) ?? this.deps.opts.selfPlace?.();
    if (place) this.sunPlace = { checkedInAt: mine.checkedInAt, place };
    return place;
  }
}
