/**
 * Overdue alert (docs/SPEC.md "Safety"): fires at sunset plus the grace
 * time (default 30 minutes; club admins can change it). Never uses legal
 * shooting hours.
 *
 * - Our own phone prompts first at the deadline ("Still out? Extend 30 min /
 *   Check out"). With no answer for `selfPromptMinutes`, it broadcasts the
 *   OverdueAlert itself.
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
}

interface SelfPrompt {
  key: string;
  overdueAt: number;
  alertAt: number;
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
    const me = this.ctx.client.myNodeNum;
    const mine = this.opts.checkIns.current;
    if (!mine || !me) {
      if (this.prompt) this.clearPrompt('checkedOut');
      return;
    }
    const due = this.deadlineForSelf(mine);
    if (this.prompt && this.prompt.overdueAt !== due) this.clearPrompt('extended');
    if (due === undefined || t < due) return;
    const key = keyOf(me, due);
    if (this.prompt || this.raised.has(key) || this.alerted.has(key)) return;
    // The prompt that was up before a relaunch keeps its time: no extra minutes unanswered.
    const restored = this.restoredPrompt?.overdueAt === due ? this.restoredPrompt : null;
    this.restoredPrompt = null;
    const alertAt = restored?.alertAt ?? t + this.config.selfPromptMinutes * MINUTE_MS;
    this.prompt = {
      key,
      overdueAt: due,
      alertAt,
      timer: this.ctx.timers.setTimeout(
        () => {
          const p = this.prompt;
          this.prompt = null;
          const still = this.opts.checkIns.current;
          if (p && still && this.deadlineForSelf(still) === p.overdueAt) {
            this.raise(me, still.messageId, p.overdueAt, true, 'detected');
            const place = still.placement.pin ?? this.locate(me);
            this.sendAlert(me, still.messageId, p.key, place);
          }
          this.changed();
        },
        Math.max(0, alertAt - t),
      ),
    };
    this.emit('selfPrompt', { overdueAt: due, alertAt });
    this.changed();
  }

  private clearPrompt(reason?: 'extended' | 'checkedOut'): void {
    if (!this.prompt) return;
    this.ctx.timers.clearTimeout(this.prompt.timer);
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
    const place = mine.placement.pin ?? this.sunPlace(this.ctx.client.myNodeNum);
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
            this.sendAlert(m.node, now.checkInId, key, now.pin ?? this.locate(m.node));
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
    if (a.subject === me) return;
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
   * the wrong place).
   */
  private locate(node: number): LatLon | undefined {
    if (this.opts.locationOf) return this.opts.locationOf(node);
    return nodeLocation(this.ctx.client, node);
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

/** Last known position of a node from the radio's node DB. */
export function nodeLocation(client: MeshClient, node: number): LatLon | undefined {
  const p = client.nodes.get(node)?.position;
  if (p?.latitudeI === undefined || p.longitudeI === undefined) return undefined;
  if (p.latitudeI === 0 && p.longitudeI === 0) return undefined;
  return { lat: p.latitudeI / 1e7, lon: p.longitudeI / 1e7 };
}
