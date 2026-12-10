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
import {
  AppMessageType,
  Emitter,
  randomUint32,
  type LatLon,
  type MeshClient,
  type OverdueAlert,
  type Unsubscribe,
} from '@huntclub/mesh';
import {
  wirePlacement,
  zoneWhereFields,
  type CheckInBoard,
  type CheckInController,
  type MemberCheckIn,
  type OpenCheckIn,
} from './checkIn';
import { CORE_CONFIG, DAY_MS, KEPT_SAFETY_RECORDS, MINUTE_MS, type CoreConfig } from './config';
import { memberOuting, nodeFix, outingPosition, type Outing } from './position';
import { SUN, type SunApi } from '@huntclub/shared';
import {
  randomFraction,
  resolveContext,
  unixSeconds,
  type CoreContext,
  type ResolvedContext,
} from './context';

/**
 * When a check-in becomes overdue: the first sunset + grace after the
 * check-in time at the given place, or the hunter's extension (`until`) if
 * later. Undefined when neither is known (no sunset in polar day/night and
 * no extension).
 */
export function overdueAt(
  checkedInAt: number,
  place: LatLon,
  graceMinutes: number,
  sun: SunApi,
  until?: number,
): number | undefined {
  let deadline: number | undefined;
  for (let dayOffset = 0; dayOffset <= 1 && deadline === undefined; dayOffset++) {
    const day = sun.localCalendarDay(new Date(checkedInAt + dayOffset * DAY_MS));
    const times = sun.sunTimes(day, place.lat, place.lon);
    if (times.kind !== 'normal') break;
    const at = times.sunset.getTime() + graceMinutes * MINUTE_MS;
    // Checked in after this evening's deadline (a night hunt): use tomorrow's.
    if (at > checkedInAt) deadline = at;
  }
  if (until === undefined) return deadline;
  return deadline === undefined ? until : Math.max(deadline, until);
}

export interface OverdueEvent {
  /** Node number of the hunter who is overdue. */
  subject: number;
  /** True when it is us. */
  self: boolean;
  checkInId: number;
  overdueAt: number;
  /** Our own detection, or an OverdueAlert heard from someone else. */
  source: 'detected' | 'heard';
}

export interface SelfPromptEvent {
  /** Our deadline (ms). */
  overdueAt: number;
  /** When the alert goes out if we don't answer (ms). */
  alertAt: number;
}

/**
 * What the monitor keeps on the phone (core's SafetyKeeper), so a relaunch or a new radio link
 * neither alerts twice nor gives an unanswered "Still out?" more time.
 */
export interface OverdueState {
  /** "subject:deadline" some phone already sent an OverdueAlert for (most recent last). */
  alerted: string[];
  /** Our "Still out?" prompt, while it is up. */
  selfPrompt: SelfPromptEvent | null;
}

export interface OverdueEvents {
  /** Someone (or we) is overdue and the party has been or is being alerted. */
  overdue: OverdueEvent;
  /** Our deadline passed: ask "Still out? Extend / Check out". */
  selfPrompt: SelfPromptEvent;
  /** We answered the prompt in time. */
  selfPromptCleared: { reason: 'extended' | 'checkedOut' };
  /** What `state` returns changed (an alert sent or heard, the prompt up or answered). */
  state: OverdueState;
}

export interface OverdueOptions {
  checkIns: CheckInController;
  board: CheckInBoard;
  /** Defaults to the on-device calculation; tests pass fixed times. */
  sun?: SunApi;
  /** Overrides of CORE_CONFIG.overdue (for example the club's grace minutes). */
  config?: Partial<CoreConfig['overdue']>;
  /**
   * Best known location of a node (its own, never another's), for its sunset and the pin in its
   * OverdueAlert. Defaults to the node DB.
   */
  locationOf?: (node: number) => LatLon | undefined;
  /**
   * Where the phone itself last found us (its GPS), for our own sunset when neither the check-in
   * nor the radio says where we are (the radio not linked yet). Only for the deadline; never sent.
   */
  selfPlace?: () => LatLon | undefined;
}

interface SelfPrompt {
  /** Which deadline it is (selfKeyOf). */
  key: string;
  overdueAt: number;
  alertAt: number;
  /** Until alertAt; undefined once it passed (the alert waits for the radio). */
  timer: unknown;
}

export class OverdueMonitor extends Emitter<OverdueEvents> {
  private readonly ctx: ResolvedContext;
  private readonly opts: OverdueOptions;
  private config: CoreConfig['overdue'];
  /** "subject:deadline" already raised as overdue. */
  private readonly raised = new Set<string>();
  /** "subject:deadline" some phone already sent an OverdueAlert for. */
  private readonly alerted = new Set<string>();
  private readonly pending = new Map<string, unknown>();
  /**
   * Others' alerts due while the radio has no node number yet (not linked since launch, or out of
   * range): an OverdueAlert can't be sent without one, so each goes once the radio is ready.
   */
  private readonly unsent = new Map<string, () => void>();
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

  constructor(ctx: CoreContext, opts: OverdueOptions) {
    super();
    this.ctx = resolveContext(ctx);
    this.opts = opts;
    this.config = { ...CORE_CONFIG.overdue, ...opts.config };
  }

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

  private changed(): void {
    this.emit('state', this.state);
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

  // ---- Other members: wait, then one phone alerts ----

  private deadlineForMember(m: MemberCheckIn): number | undefined {
    const place = m.pin ?? this.sunPlace(m.node);
    return place
      ? overdueAt(m.since, place, this.config.graceMinutes, this.opts.sun ?? SUN, m.until)
      : m.until;
  }

  private checkMember(m: MemberCheckIn, t: number): void {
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
  private whenLinked(key: string, send: () => void): void {
    if (this.ctx.client.myNodeNum) send();
    else this.unsent.set(key, send);
  }

  private sendUnsent(): void {
    const waiting = [...this.unsent.values()];
    this.unsent.clear();
    waiting.forEach((send) => send());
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

  private raise(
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

  private sendAlert(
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
  private locate(node: number, outing?: Outing): LatLon | undefined {
    if (this.opts.locationOf) return this.opts.locationOf(node);
    return nodeLocation(this.ctx.client, node, outing);
  }

  /**
   * Where to read `node`'s sunset: their location, else ours (the same ground: sunset differs by
   * seconds). Only for the deadline; never sent.
   */
  private sunPlace(node: number): LatLon | undefined {
    const me = this.ctx.client.myNodeNum;
    return this.locate(node) ?? (node === me ? undefined : this.locate(me));
  }
}

const keyOf = (subject: number, deadline: number) => `${subject >>> 0}:${deadline}`;
/** Whom a keyOf key is about. */
const subjectOfKey = (key: string) => Number(key.slice(0, key.indexOf(':')));

/**
 * Which of our own deadlines this is, without the radio's node number: the check-in (its time,
 * kept across mode changes and new radio links) and its extension.
 */
const selfKeyOf = (mine: OpenCheckIn) => `self:${mine.checkedInAt}:${mine.until ?? 0}`;

/** A key about our own deadline: selfKeyOf's, or an earlier version's keyOf(our node, …). */
const isSelfKey = (key: string, me: number) =>
  key.startsWith('self:') || (me !== 0 && key.startsWith(`${me >>> 0}:`));

/**
 * The prompt is still for this deadline: the same check-in and extension, moved by less than a
 * minute (a fix from elsewhere puts sunset seconds away; a grace change or extension moves more).
 */
const sameDeadline = (p: Pick<SelfPrompt, 'key' | 'overdueAt'>, key: string, due?: number) =>
  p.key === key && due !== undefined && Math.abs(due - p.overdueAt) < MINUTE_MS;

/**
 * Last known position of a node from the radio's node DB. With `outing`, only one heard on that
 * outing (position.ts, the rule the map uses); without, any fix (for sunset: the same ground).
 */
export function nodeLocation(
  client: Pick<MeshClient, 'nodes'>,
  node: number,
  outing?: Outing,
): LatLon | undefined {
  const record = client.nodes.get(node);
  if (!record) return undefined;
  if (!outing) return nodeFix(record);
  const at = outingPosition(record, outing);
  return at && { lat: at.lat, lon: at.lon };
}
