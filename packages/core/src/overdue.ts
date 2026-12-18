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
 *
 * It composes collaborators that each own their state: what was raised and alerted
 * (overdueRecord.ts), the alert on the air (overdueAlerts.ts), our own deadline (selfOverdue.ts)
 * and others' (othersOverdue.ts), wired in overdueParts.ts.
 */
import { AppMessageType, Emitter, type OverdueAlert, type Unsubscribe } from '@huntclub/mesh';
import { CORE_CONFIG, KEPT_SAFETY_RECORDS, MINUTE_MS, type CoreConfig } from './config';
import { resolveContext, type CoreContext, type ResolvedContext } from './context';
import type { OverdueContext } from './overdueContext';
import { composeOverdue, type OverdueParts } from './overdueParts';
import type { OverdueEvents, OverdueOptions, OverdueState, SelfPromptEvent } from './overdueRules';
import { isSelfKey, keyOf, selfKeyOf, subjectOfKey } from './overdueKeys';

export class OverdueMonitor extends Emitter<OverdueEvents> {
  private readonly ctx: ResolvedContext;
  private readonly opts: OverdueOptions;
  private config: CoreConfig['overdue'];
  private readonly record: OverdueParts['record'];
  private readonly self: OverdueParts['self'];
  private readonly others: OverdueParts['others'];
  private timer: unknown;
  private offs: Unsubscribe[] = [];

  constructor(ctx: CoreContext, opts: OverdueOptions) {
    super();
    this.ctx = resolveContext(ctx);
    this.opts = opts;
    this.config = { ...CORE_CONFIG.overdue, ...opts.config };
    const context: OverdueContext = {
      ctx: this.ctx,
      opts,
      config: () => this.config,
      emit: (event, payload) => this.emit(event, payload),
      changed: () => this.changed(),
    };
    ({ record: this.record, self: this.self, others: this.others } = composeOverdue(context));
  }

  start(): this {
    this.offs.push(
      this.ctx.client.on('appMessage', ({ message }) => {
        if (message.type === AppMessageType.OverdueAlert) this.onHeard(message);
      }),
      // Extend or check out answers the prompt right away.
      this.opts.checkIns.on('change', () => this.self.check(this.ctx.now())),
      // A new radio link knows our node number only now: our check-out, extension or "I'm OK"
      // waiting for it goes first (before an alert from a "Still out?" it answered), then alerts
      // waiting for it, and our own deadline is checked at once.
      this.ctx.client.on('ready', () => {
        this.opts.checkIns.outbox.flush();
        this.others.sendUnsent();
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
    this.self.clear();
    this.others.stop();
    this.offs.forEach((off) => off());
    this.offs = [];
  }

  /** Our "Still out?" prompt while it is up (as last sent in 'selfPrompt'), else null. */
  get selfPrompt(): SelfPromptEvent | null {
    return this.self.current;
  }

  /** What to keep on the phone (see OverdueState). */
  get state(): OverdueState {
    return {
      alerted: this.record.alertedKeys.slice(-KEPT_SAFETY_RECORDS),
      selfPrompt: this.selfPrompt,
    };
  }

  /**
   * Takes back what was kept before a relaunch or a new radio link: alerts already sent are not
   * sent again, and a "Still out?" prompt that was up comes back with its original alert time (the
   * alert goes at once if that has passed). Everything is checked again now.
   */
  restore(state: OverdueState): void {
    for (const key of state.alerted) this.record.markAlerted(key);
    this.self.restore(state.selfPrompt);
    this.check();
  }

  /** Our current deadline (ms), if computable. */
  get selfDeadline(): number | undefined {
    const mine = this.opts.checkIns.current;
    return mine ? this.self.deadlineFor(mine) : undefined;
  }

  /**
   * The "Still out?" prompt our current deadline will raise, while that deadline is still ahead
   * and no prompt is up; else null. A phone hands it to the system before the app is suspended,
   * so the prompt still shows on a locked phone at the deadline.
   */
  get upcomingSelfPrompt(): SelfPromptEvent | null {
    const due = this.selfDeadline;
    if (this.self.isUp || due === undefined || due <= this.ctx.now()) return null;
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
    this.self.check(t);
    for (const m of this.opts.board.all) this.others.check(m, t);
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
    this.others.forget(others);
    if (this.record.forget(others)) this.changed();
  }

  private changed(): void {
    this.emit('state', this.state);
  }

  private onHeard(a: OverdueAlert): void {
    const me = this.ctx.client.myNodeNum;
    // A late alert about a check-in they have since checked out of: they are back, no alarm. One
    // about ours is history too: never taken for the check-in open now, whose alert is its own;
    // whoever sent it missed our CheckOut, so it goes again.
    const ended =
      a.subject === me
        ? this.opts.checkIns.endedHere(a.checkInId, a.time)
        : this.opts.board.beforeCheckOut(a.subject, a.checkInId, a.time);
    if (ended && a.subject === me) this.opts.checkIns.repeatCheckOut(this.config.repeatCheckOutMs);
    if (ended) return;
    const mine = this.opts.checkIns.current;
    const member = this.opts.board.get(a.subject);
    const due =
      a.subject === me
        ? mine
          ? this.self.deadlineFor(mine)
          : undefined
        : member
          ? this.others.deadlineFor(member)
          : undefined;
    const key =
      due !== undefined ? keyOf(a.subject, due) : `${a.subject >>> 0}:id${a.checkInId ?? 0}`;
    this.record.markAlerted(key);
    this.changed();
    this.others.cancel(key);
    if (a.subject === me) {
      // Our own alert, sent by us before a relaunch or by another phone: no prompt for it now.
      if (mine) this.record.markAlerted(selfKeyOf(mine));
      return;
    }
    this.record.raise(a.subject, a.checkInId ?? 0, due ?? this.ctx.now(), false, 'heard', key);
  }
}
