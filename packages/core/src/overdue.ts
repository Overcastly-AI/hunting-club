/**
 * Overdue alert (docs/SPEC.md "Safety"): fires at sunset plus the grace
 * time (default 30 minutes; club admins can change it). Never uses legal
 * shooting hours.
 *
 * - Our own phone prompts first at the deadline ("Still out? Extend 30 min /
 *   Check out"). With no answer for `selfPromptMinutes`, it broadcasts the
 *   OverdueAlert itself. The prompt never needs the radio (just relaunched,
 *   radio off or out of range): only the alert waits for it, and the prompt
 *   stays up, still answerable, until the radio links and the alert goes.
 * - Other phones wait `othersDelayMinutes` past someone's deadline (giving
 *   that hunter's phone the first chance), then one of them alerts: each
 *   waits a random moment and stays quiet if another alert was heard.
 * - An extension (CheckIn with `until`) moves the deadline for everyone.
 *
 * Sunset comes from `sun.ts` in this package; tests inject fixed times
 * through `OverdueOptions.sun`.
 */
import { AppMessageType, type LatLon, type OverdueAlert, type Unsubscribe } from '@huntclub/mesh';
import { SUN } from '@huntclub/shared';
import { KEPT_SAFETY_RECORDS, MINUTE_MS } from './config';
import type { OpenCheckIn } from './openCheckIn';
import { OverdueAlerts } from './overdueAlerts';
import { overdueAt, type OverdueState, type SelfPromptEvent } from './overdueRules';
import {
  isSelfKey,
  keyOf,
  sameDeadline,
  selfKeyOf,
  subjectOfKey,
  type SelfPrompt,
} from './overdueKeys';

export class OverdueMonitor extends OverdueAlerts {
  private prompt: SelfPrompt | null = null;
  /**
   * Where our current check-in's sunset is read (its first known place, kept for that check-in):
   * a new fix or the radio linking never nudges our deadline by seconds.
   */
  private selfSunPlace: { checkedInAt: number; place: LatLon } | undefined;
  /** A prompt that was up before a relaunch (restore): it keeps its alert time. */
  private restoredPrompt: SelfPromptEvent | null = null;
  private timer: unknown;
  private offs: Unsubscribe[] = [];

  start(): this {
    this.offs.push(
      this.ctx.client.on('appMessage', ({ message }) => {
        if (message.type === AppMessageType.OverdueAlert) this.onHeard(message);
      }),
      // Extend or check out answers the prompt right away.
      this.opts.checkIns.on('change', () => this.checkSelf(this.ctx.now())),
      // A new radio link knows our node number only now: alerts waiting for it go, and our own
      // deadline is checked at once.
      this.ctx.client.on('ready', () => {
        this.sendUnsent();
        this.check();
      }),
    );
    const loop = () => {
      this.check();
      this.timer = this.ctx.timers.setTimeout(loop, this.config.checkIntervalMs);
    };
    loop();
    return this;
  }

  stop(): void {
    if (this.timer !== undefined) this.ctx.timers.clearTimeout(this.timer);
    this.timer = undefined;
    this.clearPrompt();
    for (const t of this.pending.values()) this.ctx.timers.clearTimeout(t);
    this.pending.clear();
    this.unsent.clear();
    this.offs.forEach((off) => off());
    this.offs = [];
  }

  /** Our "Still out?" prompt while it is up (as last sent in 'selfPrompt'), else null. */
  get selfPrompt(): SelfPromptEvent | null {
    const prompt = this.prompt;
    return prompt ? { overdueAt: prompt.overdueAt, alertAt: prompt.alertAt } : null;
  }

  /** What to keep on the phone (see OverdueState). */
  get state(): OverdueState {
    return { alerted: [...this.alerted].slice(-KEPT_SAFETY_RECORDS), selfPrompt: this.selfPrompt };
  }

  /**
   * Takes back what was kept before a relaunch or a new radio link: alerts already sent are not
   * sent again, and a "Still out?" prompt that was up comes back with its original alert time (the
   * alert goes at once if that has passed). Everything is checked again now.
   */
  restore(state: OverdueState): void {
    for (const key of state.alerted) this.alerted.add(key);
    if (!this.prompt && state.selfPrompt) this.restoredPrompt = state.selfPrompt;
    this.check();
  }

  /**
   * Forgets every alert raised, sent or waiting to go about others (with `about`, only about the
   * hunters it picks): the hunter left the group they are in (a party; core's
   * SafetyKeeper.leaveGroup). Ours stay: our own check-in decides them (checked out, the prompt
   * goes; still out, an alert already sent is not sent again).
   */
  forgetOthers(about: (node: number) => boolean = () => true): void {
    const me = this.ctx.client.myNodeNum;
    const others = (key: string) => !isSelfKey(key, me) && about(subjectOfKey(key));
    for (const [key, timer] of this.pending) {
      if (!others(key)) continue;
      this.ctx.timers.clearTimeout(timer);
      this.pending.delete(key);
    }
    for (const key of this.unsent.keys()) if (others(key)) this.unsent.delete(key);
    for (const key of this.raised) if (others(key)) this.raised.delete(key);
    const before = this.alerted.size;
    for (const key of this.alerted) if (others(key)) this.alerted.delete(key);
    if (this.alerted.size !== before) this.changed();
  }

  /** Our current deadline (ms), if computable. */
  get selfDeadline(): number | undefined {
    const mine = this.opts.checkIns.current;
    return mine ? this.deadlineForSelf(mine) : undefined;
  }

  /**
   * The "Still out?" prompt our current deadline will raise, while that deadline is still ahead
   * and no prompt is up; else null. A phone hands it to the system before the app is suspended,
   * so the prompt still shows on a locked phone at the deadline.
   */
  get upcomingSelfPrompt(): SelfPromptEvent | null {
    const due = this.selfDeadline;
    if (this.prompt || due === undefined || due <= this.ctx.now()) return null;
    return { overdueAt: due, alertAt: due + this.config.selfPromptMinutes * MINUTE_MS };
  }

  /**
   * The club admin changed the grace time: every deadline moves, checked again now. What was
   * raised, alerted or prompted stays (a prompt whose deadline moved is cleared as extended).
   */
  setGraceMinutes(minutes: number): void {
    if (minutes === this.config.graceMinutes) return;
    this.config = { ...this.config, graceMinutes: minutes };
    this.check();
  }

  /** "Still out? Extend": convenience for the prompt's button. */
  extend(minutes: number = this.config.extendMinutes): void {
    this.opts.checkIns.extend(minutes);
  }

  /** Evaluates every open check-in now. Called on the timer; callable directly. */
  check(): void {
    const t = this.ctx.now();
    this.checkSelf(t);
    for (const m of this.opts.board.all) this.checkMember(m, t);
  }

  // ---- Our own check-in: prompt first, alert if no answer ----

  private checkSelf(t: number): void {
    const mine = this.opts.checkIns.current;
    if (!mine) {
      if (this.prompt) this.clearPrompt('checkedOut');
      return;
    }
    const due = this.deadlineForSelf(mine);
    const key = selfKeyOf(mine);
    if (this.prompt && !sameDeadline(this.prompt, key, due)) this.clearPrompt('extended');
    // Unanswered past its alert time, waiting for the radio: the alert goes once it is linked.
    if (this.prompt) {
      if (this.prompt.timer === undefined) this.alertSelf();
      return;
    }
    if (due === undefined || t < due || this.selfHandled(key, due)) return;
    // The prompt that was up before a relaunch keeps its time: no extra minutes unanswered.
    const kept = this.restoredPrompt;
    const restored = kept && Math.abs(kept.overdueAt - due) < MINUTE_MS ? kept : null;
    this.restoredPrompt = null;
    const alertAt = restored?.alertAt ?? t + this.config.selfPromptMinutes * MINUTE_MS;
    const prompt: SelfPrompt = { key, overdueAt: due, alertAt, timer: undefined };
    prompt.timer = this.ctx.timers.setTimeout(
      () => {
        prompt.timer = undefined;
        this.alertSelf();
      },
      Math.max(0, alertAt - t),
    );
    this.prompt = prompt;
    this.emit('selfPrompt', { overdueAt: due, alertAt });
    this.changed();
  }

  /** Our deadline `key` (at `due`) was prompted, raised or alerted already. */
  private selfHandled(key: string, due: number): boolean {
    if (this.raised.has(key) || this.alerted.has(key)) return true;
    // As kept by an earlier version, by node number and deadline.
    const me = this.ctx.client.myNodeNum;
    const old = me ? keyOf(me, due) : undefined;
    return old !== undefined && (this.raised.has(old) || this.alerted.has(old));
  }

  /**
   * Our prompt went unanswered: the OverdueAlert goes, once the radio knows our node number. Until
   * then the prompt stays up (kept, so a relaunch keeps its alert time) and can still be answered.
   */
  private alertSelf(): void {
    const p = this.prompt;
    const me = this.ctx.client.myNodeNum;
    if (!p || p.timer !== undefined || !me) return;
    this.prompt = null;
    const still = this.opts.checkIns.current;
    if (still && sameDeadline(p, selfKeyOf(still), this.deadlineForSelf(still))) {
      this.raised.add(p.key);
      this.alerted.add(p.key);
      this.raise(me, still.messageId, p.overdueAt, true, 'detected');
      const place = still.placement.pin ?? this.locate(me, { startedAt: still.checkedInAt });
      this.sendAlert(me, still.messageId, keyOf(me, p.overdueAt), place);
    }
    this.changed();
  }

  private clearPrompt(reason?: 'extended' | 'checkedOut'): void {
    if (!this.prompt) return;
    if (this.prompt.timer !== undefined) this.ctx.timers.clearTimeout(this.prompt.timer);
    this.prompt = null;
    // Stopping (no reason) is not an answer: what is kept still says the prompt is up.
    if (!reason) return;
    this.emit('selfPromptCleared', { reason });
    this.changed();
  }

  private deadlineForSelf(mine: OpenCheckIn): number | undefined {
    const place = this.selfPlaceFor(mine);
    return place
      ? overdueAt(
          mine.checkedInAt,
          place,
          this.config.graceMinutes,
          this.opts.sun ?? SUN,
          mine.until,
        )
      : mine.until;
  }

  /**
   * Where to read our sunset: the check-in's pin, else the first place known for this check-in
   * (the radio's position, else the phone's own fix), kept so the deadline stays put.
   */
  private selfPlaceFor(mine: OpenCheckIn): LatLon | undefined {
    if (mine.placement.pin) return mine.placement.pin;
    const kept = this.selfSunPlace;
    if (kept?.checkedInAt === mine.checkedInAt) return kept.place;
    const me = this.ctx.client.myNodeNum;
    const place = (me ? this.sunPlace(me) : undefined) ?? this.opts.selfPlace?.();
    if (place) this.selfSunPlace = { checkedInAt: mine.checkedInAt, place };
    return place;
  }

  private onHeard(a: OverdueAlert): void {
    const me = this.ctx.client.myNodeNum;
    // A late alert about a check-in they have since checked out of: they are back, no alarm. One
    // about ours is history too: never taken for the check-in open now, whose alert is its own.
    const ended =
      a.subject === me
        ? this.opts.checkIns.endedHere(a.checkInId, a.time)
        : this.opts.board.beforeCheckOut(a.subject, a.checkInId, a.time);
    if (ended) return;
    const mine = this.opts.checkIns.current;
    const member = this.opts.board.get(a.subject);
    const due =
      a.subject === me
        ? mine
          ? this.deadlineForSelf(mine)
          : undefined
        : member
          ? this.deadlineForMember(member)
          : undefined;
    const key =
      due !== undefined ? keyOf(a.subject, due) : `${a.subject >>> 0}:id${a.checkInId ?? 0}`;
    this.alerted.add(key);
    this.changed();
    const pending = this.pending.get(key);
    if (pending !== undefined) {
      this.ctx.timers.clearTimeout(pending);
      this.pending.delete(key);
    }
    this.unsent.delete(key);
    if (a.subject === me) {
      // Our own alert, sent by us before a relaunch or by another phone: no prompt for it now.
      if (mine) this.alerted.add(selfKeyOf(mine));
      return;
    }
    this.raise(a.subject, a.checkInId ?? 0, due ?? this.ctx.now(), false, 'heard', key);
  }
}
