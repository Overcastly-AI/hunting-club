/**
 * Other members' deadlines, as OverdueMonitor (overdue.ts) watches them: past a member's deadline
 * by `othersDelayMinutes` (their own phone has had the first chance), it is raised here, and one
 * phone alerts after a random moment (each waits; an alert heard meanwhile stops the rest). An
 * alert due while our radio has no node number waits for it.
 */
import { SUN } from '@huntclub/shared';
import { MINUTE_MS } from './config';
import { randomFraction } from './context';
import type { MemberCheckIn } from './memberCheckIn';
import type { AlertSender } from './overdueAlerts';
import type { OverdueContext } from './overdueContext';
import type { OverdueRecord } from './overdueRecord';
import { overdueAt } from './overdueRules';
import { keyOf } from './overdueKeys';
import { memberOuting } from './position';

/** What the watch on others runs on. */
export interface OthersOverdueDeps extends Pick<OverdueContext, 'ctx' | 'opts' | 'config'> {
  readonly record: Pick<OverdueRecord, 'isRaised' | 'raise'>;
  readonly alerts: Pick<AlertSender, 'send' | 'locate' | 'sunPlace'>;
}

export class OthersOverdue {
  /** Alerts waiting their random moment, by deadline key. */
  private readonly pending = new Map<string, unknown>();
  /**
   * Others' alerts due while the radio has no node number yet (not linked since launch, or out of
   * range): an OverdueAlert can't be sent without one, so each goes once the radio is ready.
   */
  private readonly unsent = new Map<string, () => void>();

  constructor(private readonly deps: OthersOverdueDeps) {}

  /** `m`'s deadline (ms), if computable. */
  deadlineFor(m: MemberCheckIn): number | undefined {
    const { opts, config, alerts } = this.deps;
    const place = m.pin ?? alerts.sunPlace(m.node);
    return place
      ? overdueAt(m.since, place, config().graceMinutes, opts.sun ?? SUN, m.until)
      : m.until;
  }

  /** Raises `m` past their deadline and the wait at `t`, and alerts after a random moment. */
  check(m: MemberCheckIn, t: number): void {
    const { ctx, config, record } = this.deps;
    const due = this.deadlineFor(m);
    if (due === undefined || t < due + config().othersDelayMinutes * MINUTE_MS) return;
    const key = keyOf(m.node, due);
    if (record.isRaised(key)) return;
    record.raise(m.node, m.checkInId, due, false, 'detected');
    const delay = Math.floor(randomFraction(ctx.random) * config().alertJitterMs);
    this.pending.set(
      key,
      ctx.timers.setTimeout(() => {
        this.pending.delete(key);
        this.whenLinked(key, () => this.alertIfStillOut(m.node, due, key));
      }, delay),
    );
  }

  /** The radio is ready: alerts that waited for it go now. */
  sendUnsent(): void {
    const waiting = [...this.unsent.values()];
    this.unsent.clear();
    waiting.forEach((send) => send());
  }

  /** An alert for deadline `key` was heard: ours, waiting or not sent yet, never goes. */
  cancel(key: string): void {
    const pending = this.pending.get(key);
    if (pending !== undefined) {
      this.deps.ctx.timers.clearTimeout(pending);
      this.pending.delete(key);
    }
    this.unsent.delete(key);
  }

  /** Forgets the alerts waiting that `which` picks (by deadline key). */
  forget(which: (key: string) => boolean): void {
    for (const [key, timer] of this.pending) {
      if (!which(key)) continue;
      this.deps.ctx.timers.clearTimeout(timer);
      this.pending.delete(key);
    }
    for (const key of this.unsent.keys()) if (which(key)) this.unsent.delete(key);
  }

  /** Stops every alert waiting. */
  stop(): void {
    for (const t of this.pending.values()) this.deps.ctx.timers.clearTimeout(t);
    this.pending.clear();
    this.unsent.clear();
  }

  /** The alert about `node`, if they are still out, and not extended or checked out meanwhile. */
  private alertIfStillOut(node: number, due: number, key: string): void {
    const { opts, alerts } = this.deps;
    const now = opts.board.get(node);
    if (now && this.deadlineFor(now) === due) {
      const outing = memberOuting(now, opts.board.checkedOutAt(node));
      alerts.send(node, now.checkInId, key, now.pin ?? alerts.locate(node, outing));
    }
  }

  /**
   * Runs `send` now, or once the radio is ready when it has no node number yet. Never throws for
   * want of a radio: this runs in a timer, where a throw would close the app.
   */
  private whenLinked(key: string, send: () => void): void {
    if (this.deps.ctx.client.myNodeNum) send();
    else this.unsent.set(key, send);
  }
}
