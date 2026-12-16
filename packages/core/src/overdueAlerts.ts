/**
 * The alerting half of OverdueMonitor (overdue.ts): what was raised and alerted, others'
 * check-ins waited on (one phone alerts after a random moment), and the OverdueAlert sent on the
 * air, once the radio is linked.
 */
import { AppMessageType, Emitter, randomUint32, type LatLon } from '@huntclub/mesh';
import { SUN } from '@huntclub/shared';
import { CORE_CONFIG, MINUTE_MS, type CoreConfig } from './config';
import {
  randomFraction,
  resolveContext,
  unixSeconds,
  type CoreContext,
  type ResolvedContext,
} from './context';
import type { MemberCheckIn } from './memberCheckIn';
import { wirePlacement, zoneWhereFields } from './placement';
import { memberOuting, type Outing } from './position';
import {
  nodeLocation,
  overdueAt,
  type OverdueEvent,
  type OverdueEvents,
  type OverdueOptions,
  type OverdueState,
} from './overdueRules';
import { isSelfKey, keyOf, subjectOfKey } from './overdueKeys';

export abstract class OverdueAlerts extends Emitter<OverdueEvents> {
  protected readonly ctx: ResolvedContext;
  protected readonly opts: OverdueOptions;
  protected config: CoreConfig['overdue'];
  /** "subject:deadline" already raised as overdue. */
  protected readonly raised = new Set<string>();
  /** "subject:deadline" some phone already sent an OverdueAlert for. */
  protected readonly alerted = new Set<string>();
  protected readonly pending = new Map<string, unknown>();
  /**
   * Others' alerts due while the radio has no node number yet (not linked since launch, or out of
   * range): an OverdueAlert can't be sent without one, so each goes once the radio is ready.
   */
  protected readonly unsent = new Map<string, () => void>();
  /** When our CheckOut last went again for a late alert about the check-in it ended. */
  private checkOutRepeatedAt = Number.NEGATIVE_INFINITY;

  constructor(ctx: CoreContext, opts: OverdueOptions) {
    super();
    this.ctx = resolveContext(ctx);
    this.opts = opts;
    this.config = { ...CORE_CONFIG.overdue, ...opts.config };
  }

  /** What to keep on the phone (see OverdueState). */
  abstract get state(): OverdueState;

  protected changed(): void {
    this.emit('state', this.state);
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

  // ---- Other members: wait, then one phone alerts ----

  protected deadlineForMember(m: MemberCheckIn): number | undefined {
    const place = m.pin ?? this.sunPlace(m.node);
    return place
      ? overdueAt(m.since, place, this.config.graceMinutes, this.opts.sun ?? SUN, m.until)
      : m.until;
  }

  protected checkMember(m: MemberCheckIn, t: number): void {
    const due = this.deadlineForMember(m);
    if (due === undefined || t < due + this.config.othersDelayMinutes * MINUTE_MS) return;
    const key = keyOf(m.node, due);
    if (this.raised.has(key)) return;
    this.raise(m.node, m.checkInId, due, false, 'detected');
    const delay = Math.floor(randomFraction(this.ctx.random) * this.config.alertJitterMs);
    this.pending.set(
      key,
      this.ctx.timers.setTimeout(() => {
        this.pending.delete(key);
        this.whenLinked(key, () => {
          const now = this.opts.board.get(m.node);
          // Still out, and not extended or checked out meanwhile.
          if (now && this.deadlineForMember(now) === due) {
            const outing = memberOuting(now, this.opts.board.checkedOutAt(m.node));
            this.sendAlert(m.node, now.checkInId, key, now.pin ?? this.locate(m.node, outing));
          }
        });
      }, delay),
    );
  }

  // ---- Alerts on the air ----

  /**
   * Runs `send` now, or once the radio is ready when it has no node number yet. Never throws for
   * want of a radio: this runs in a timer, where a throw would close the app.
   */
  protected whenLinked(key: string, send: () => void): void {
    if (this.ctx.client.myNodeNum) send();
    else this.unsent.set(key, send);
  }

  protected sendUnsent(): void {
    const waiting = [...this.unsent.values()];
    this.unsent.clear();
    waiting.forEach((send) => send());
  }

  /**
   * An alert about a check-in we checked out of: our CheckOut goes again (repeatCheckOut), at most
   * once per `repeatCheckOutMs` however many phones alert, to save airtime.
   */
  protected repeatCheckOut(): void {
    const t = this.ctx.now();
    if (t - this.checkOutRepeatedAt < this.config.repeatCheckOutMs) return;
    this.checkOutRepeatedAt = t;
    this.opts.checkIns.repeatCheckOut();
  }

  protected raise(
    subject: number,
    checkInId: number,
    at: number,
    self: boolean,
    source: OverdueEvent['source'],
    key = keyOf(subject, at),
  ): void {
    if (this.raised.has(key)) return;
    this.raised.add(key);
    this.emit('overdue', { subject, self, checkInId, overdueAt: at, source });
  }

  protected sendAlert(
    subject: number,
    checkInId: number,
    key: string,
    place: LatLon | undefined,
  ): void {
    if (this.alerted.has(key)) return;
    this.alerted.add(key);
    this.changed();
    const { client, random, now } = this.ctx;
    const self = subject === client.myNodeNum;
    const mine = this.opts.checkIns.current;
    const member = this.opts.board.get(subject);
    const mode = self ? mine?.placement.mode : member?.mode;
    // Sharing zone only: the last zone only, never a point (nobody has it; research note, owner
    // question 3). An Ask for a Hand is how such a hunter shares their exact location.
    const zoneOnly = self ? this.opts.checkIns.share === 'zone' : member?.share === 'zone';
    // Otherwise their own last known point (never ours: locate), else the stand or zone their
    // check-in names (one of them: the alert stays inside its size budget), else nothing.
    const placement = self ? mine?.placement : member;
    const where = zoneOnly
      ? zoneWhereFields(self ? mine?.where : member)
      : place
        ? { pin: place }
        : placement
          ? wirePlacement(placement)
          : {};
    client.sendAppMessage({
      type: AppMessageType.OverdueAlert,
      id: randomUint32(random),
      sender: client.myNodeNum,
      time: unixSeconds(now()),
      subject,
      checkInId,
      ...where,
      ...(mode ? { mode } : {}),
    });
  }

  /**
   * `node`'s own last known location, never anyone else's: it can go out as their pin in an
   * OverdueAlert, so it must not be ours (that would send our position as theirs and searchers to
   * the wrong place). With `outing` (a pin to send), only a position heard on that outing
   * (position.ts): one from before the check-in or a check-out never goes out as where they are.
   */
  protected locate(node: number, outing?: Outing): LatLon | undefined {
    if (this.opts.locationOf) return this.opts.locationOf(node);
    return nodeLocation(this.ctx.client, node, outing);
  }

  /**
   * Where to read `node`'s sunset: their location, else ours (the same ground: sunset differs by
   * seconds). Only for the deadline; never sent.
   */
  protected sunPlace(node: number): LatLon | undefined {
    const me = this.ctx.client.myNodeNum;
    return this.locate(node) ?? (node === me ? undefined : this.locate(me));
  }
}
