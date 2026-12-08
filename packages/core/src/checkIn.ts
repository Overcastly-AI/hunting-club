/**
 * Check-in (docs/SPEC.md "Ways to hunt").
 *
 * - CheckInController: our own check-in. One open check-in at a time; the
 *   mode can change without checking out; each check-in or mode change sends
 *   a CheckIn app message, check-out sends CheckOut. Location is shared only
 *   while checked in (`sharingLocation`). A club place that gets a new mesh id
 *   (renumber) is announced again under it.
 * - CheckInBoard: everyone else's open check-ins, from the CheckIn/CheckOut
 *   messages we hear. Overdue detection and the map read it. A check-out is
 *   remembered, so a CheckIn from before it (a slow relay, a radio replaying its
 *   queue after a reconnect, a check-in kept from before a relaunch) never puts
 *   the hunter back: location is shared only while checked in.
 *
 * Stands are optional: At a spot and On the move work without a stand list.
 */
import {
  AppMessageType,
  CheckInMode,
  Emitter,
  randomUint32,
  type AppMessage,
  type CheckIn,
  type LatLon,
  type SendHandle,
  type Unsubscribe,
} from '@huntclub/mesh';
import { resolveContext, unixSeconds, type CoreContext, type ResolvedContext } from './context';
import { CORE_CONFIG, KEPT_SAFETY_RECORDS, MINUTE_MS, SECOND_MS } from './config';

/** Where the hunter is. Stand and area are club-only modes. */
export type Placement =
  | { mode: CheckInMode.Stand; standId: number; pin?: LatLon }
  | { mode: CheckInMode.Area; areaId: number; pin?: LatLon }
  | { mode: CheckInMode.Spot; pin: LatLon; name?: string }
  | { mode: CheckInMode.Moving; pin?: LatLon; areaId?: number };

/** Modes that need the club's stand or area list. */
export const CLUB_ONLY_MODES: readonly CheckInMode[] = [CheckInMode.Stand, CheckInMode.Area];

export interface OpenCheckIn {
  placement: Placement;
  /** Message id of the latest CheckIn we sent (the one CheckOut refers to). */
  messageId: number;
  /** When we first checked in (ms). Mode changes keep it. */
  checkedInAt: number;
  /** When the current mode started (ms). */
  modeSince: number;
  /** Set by extend(): we expect to be out until this time (ms). */
  until?: number;
}

export class CheckInError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CheckInError';
  }
}

export interface CheckInEvents {
  change: OpenCheckIn | null;
  /** Location sharing switched on (checked in) or off (checked out). */
  locationSharing: boolean;
}

export interface CheckInOptions {
  /** Club members can use At a stand and In an area. Default false (free party). */
  clubModes?: boolean;
}

/**
 * Club places whose mesh id changed (old id to new id), by kind. A stand or area made on a phone
 * offline proposes a derived id (@huntclub/shared meshIds.ts); the club API counts a new one out
 * when another place claimed it first.
 */
export interface MeshIdRenumbering {
  stands?: ReadonlyMap<number, number>;
  areas?: ReadonlyMap<number, number>;
}

export class CheckInController extends Emitter<CheckInEvents> {
  private readonly ctx: ResolvedContext;
  private readonly clubModes: boolean;
  private open: OpenCheckIn | null = null;
  /** Waiting for the radio to announce a renumbered check-in (renumber). */
  private offReady: Unsubscribe | undefined;

  constructor(ctx: CoreContext, opts: CheckInOptions = {}) {
    super();
    this.ctx = resolveContext(ctx);
    this.clubModes = opts.clubModes ?? false;
  }

  get current(): OpenCheckIn | null {
    return this.open;
  }

  /** Location is shared only while checked in. */
  get sharingLocation(): boolean {
    return this.open !== null;
  }

  /**
   * Checks in, or switches mode if already checked in (no check-out in
   * between). Sends a CheckIn message and returns its send handle.
   */
  checkIn(placement: Placement): SendHandle {
    this.validate(placement);
    return this.send(placement, undefined);
  }

  /**
   * "Still out? Extend": keeps the check-in and mode, and tells the party we
   * expect to be out `minutes` longer, so no one raises an overdue alert
   * before then.
   */
  extend(minutes: number = CORE_CONFIG.overdue.extendMinutes): SendHandle {
    if (!this.open) throw new CheckInError('Not checked in');
    return this.send(this.open.placement, this.ctx.now() + minutes * MINUTE_MS);
  }

  /**
   * Our open check-in names a stand or area whose mesh id changed: sends a fresh CheckIn under
   * the new id (same mode, check-in time and extension), so the club hears the place it is now.
   * Returns null, sending nothing, when not checked in, or checked in at no place that changed.
   *
   * With no radio link yet (a club sync that lands before the radio is ready, or with the radio
   * out of range) the check-in names the new id at once and is announced under it when the radio
   * is ready: a club reload never throws for want of a radio (it runs while the app draws).
   */
  renumber(ids: MeshIdRenumbering): SendHandle | null {
    const open = this.open;
    if (!open) return null;
    const p = open.placement;
    const changed = (id: number | undefined, map: ReadonlyMap<number, number> | undefined) => {
      const next = id ? map?.get(id) : undefined;
      return next !== undefined && next !== id ? next : undefined;
    };
    const standId = 'standId' in p ? changed(p.standId, ids.stands) : undefined;
    const areaId = 'areaId' in p ? changed(p.areaId, ids.areas) : undefined;
    if (standId === undefined && areaId === undefined) return null;
    const placement = {
      ...p,
      ...(standId === undefined ? {} : { standId }),
      ...(areaId === undefined ? {} : { areaId }),
    } as Placement;
    if (!this.ctx.client.myNodeNum) {
      this.open = { ...open, placement };
      this.emit('change', this.open);
      this.announceWhenReady();
      return null;
    }
    return this.send(placement, open.until);
  }

  /** Sends our open check-in again (as it is then) once the radio is ready. */
  private announceWhenReady(): void {
    if (this.offReady) return;
    this.offReady = this.ctx.client.once('ready', () => {
      this.offReady = undefined;
      const open = this.open;
      if (open && this.ctx.client.myNodeNum) this.send(open.placement, open.until);
    });
  }

  /** Stops waiting for the radio (these services are going). */
  dispose(): void {
    this.stopWaiting();
  }

  private stopWaiting(): void {
    this.offReady?.();
    this.offReady = undefined;
  }

  private send(placement: Placement, until: number | undefined): SendHandle {
    const { client, random, now } = this.ctx;
    // This CheckIn says where we are now: a renumbered one waiting for the radio is covered.
    this.stopWaiting();
    const t = now();
    const messageId = randomUint32(random);
    const message: CheckIn = {
      type: AppMessageType.CheckIn,
      id: messageId,
      sender: client.myNodeNum,
      time: unixSeconds(t),
      ...wirePlacement(placement),
      mode: placement.mode,
    };
    if (until !== undefined) message.until = unixSeconds(until);
    const handle = client.sendAppMessage(message);
    const prev = this.open;
    this.open = {
      placement,
      messageId,
      checkedInAt: prev?.checkedInAt ?? t,
      modeSince: prev && prev.placement.mode === placement.mode ? prev.modeSince : t,
    };
    if (until !== undefined) this.open.until = until;
    this.emit('change', this.open);
    if (!prev) this.emit('locationSharing', true);
    return handle;
  }

  /**
   * Takes back a check-in these services did not make: the one the hunter had before the app was
   * relaunched or the radio linked again (core's SafetyKeeper). Nothing is sent: the party heard it
   * already. Returns false, changing nothing, when a check-in is already open here.
   */
  restore(open: OpenCheckIn): boolean {
    if (this.open) return false;
    this.open = { ...open };
    this.emit('change', this.open);
    this.emit('locationSharing', true);
    return true;
  }

  /** Checks out and stops sharing location. */
  checkOut(): SendHandle {
    if (!this.open) throw new CheckInError('Not checked in');
    const { client, random, now } = this.ctx;
    const handle = client.sendAppMessage({
      type: AppMessageType.CheckOut,
      id: randomUint32(random),
      sender: client.myNodeNum,
      time: unixSeconds(now()),
      checkInId: this.open.messageId,
    });
    this.open = null;
    this.emit('change', null);
    this.emit('locationSharing', false);
    return handle;
  }

  private validate(p: Placement): void {
    if (!this.ctx.client.myNodeNum) throw new CheckInError('Radio not connected yet');
    if (CLUB_ONLY_MODES.includes(p.mode) && !this.clubModes) {
      throw new CheckInError('At a stand and In an area need a club');
    }
    const problem = placementProblem(p);
    if (problem) throw new CheckInError(problem);
  }
}

/**
 * What a placement lacks for its mode (a stand, an area, a spot's location), or undefined when it
 * is whole. Checked at check-in, and on a check-in read back from the phone (safetyStore.ts).
 */
export function placementProblem(p: Placement): string | undefined {
  if (p.mode === CheckInMode.Stand && !p.standId) return 'Pick a stand';
  if (p.mode === CheckInMode.Area && !p.areaId) return 'Pick an area';
  if (p.mode === CheckInMode.Spot && !p.pin) return 'A spot needs a location';
  return undefined;
}

/** The parts of a Placement that go on the wire (the spot name stays on the phone). */
function wirePlacement(p: Placement): Pick<CheckIn, 'standId' | 'areaId' | 'pin'> {
  const out: Pick<CheckIn, 'standId' | 'areaId' | 'pin'> = {};
  if ('standId' in p && p.standId) out.standId = p.standId;
  if ('areaId' in p && p.areaId) out.areaId = p.areaId;
  if (p.pin) out.pin = p.pin;
  return out;
}

/** Someone else's open check-in, as heard over the mesh. */
export interface MemberCheckIn {
  node: number;
  mode: CheckInMode;
  standId?: number;
  areaId?: number;
  pin?: LatLon;
  /** Message id of their latest CheckIn. */
  checkInId: number;
  /** When they checked in (ms): their timestamp if sent, else when we heard it. */
  since: number;
  /** They extended: expect them out until this time (ms). */
  until?: number;
  /** Their latest CheckIn's own time (Unix seconds), when it had one. */
  sentAt?: number;
  /** When this phone heard their latest CheckIn (ms, this phone's clock). */
  heardAt?: number;
}

/** Another member's latest check-out, as heard over the mesh. */
export interface MemberCheckOut {
  node: number;
  /** The check-in it ended (the CheckOut's `checkInId`), when it said. */
  checkInId?: number;
  /** The CheckOut's own time (Unix seconds), when it had one. */
  sentAt?: number;
  /** When this phone heard it (ms, this phone's clock). */
  heardAt: number;
}

/** Open check-ins of other members, kept from CheckIn / CheckOut messages. */
export class CheckInBoard extends Emitter<{ change: MemberCheckIn[] }> {
  private readonly ctx: ResolvedContext;
  private readonly entries = new Map<number, MemberCheckIn>();
  /** Each member's latest check-out, oldest first. */
  private readonly checkOuts = new Map<number, MemberCheckOut>();
  private offs: Unsubscribe[] = [];

  constructor(ctx: CoreContext) {
    super();
    this.ctx = resolveContext(ctx);
    this.offs.push(this.ctx.client.on('appMessage', ({ message }) => this.apply(message)));
  }

  get all(): MemberCheckIn[] {
    return [...this.entries.values()];
  }

  get(node: number): MemberCheckIn | undefined {
    return this.entries.get(node);
  }

  /** The latest check-outs heard, to keep on the phone (core's SafetyKeeper). */
  get checkedOut(): MemberCheckOut[] {
    return [...this.checkOuts.values()].slice(-KEPT_SAFETY_RECORDS).map((c) => ({ ...c }));
  }

  /**
   * When this phone heard `node` check out last (ms), if it did. Anything about them heard before
   * then (a position) is from an earlier outing.
   */
  checkedOutAt(node: number): number | undefined {
    return this.checkOuts.get(node)?.heardAt;
  }

  dispose(): void {
    this.offs.forEach((off) => off());
    this.offs = [];
  }

  /**
   * Takes back check-ins and check-outs heard before the app was relaunched or the radio linked
   * again (core's SafetyKeeper), so their overdue alerts still come. A check-in or check-out heard
   * since is newer and is kept: a hunter who checked out while the store was being read (the
   * radio hands over what it heard while the phone was away first thing) is not put back.
   */
  restore(entries: readonly MemberCheckIn[], checkOuts: readonly MemberCheckOut[] = []): void {
    const me = this.ctx.client.myNodeNum;
    for (const out of checkOuts) {
      if (out.node === me || this.checkOuts.has(out.node)) continue;
      this.checkOuts.set(out.node, { ...out });
    }
    let changed = false;
    for (const entry of entries) {
      if (entry.node === me || this.entries.has(entry.node)) continue;
      const out = this.checkOuts.get(entry.node);
      const heardAt = entry.heardAt ?? entry.since;
      if (out && (out.checkInId === entry.checkInId || heardAt <= out.heardAt)) continue;
      this.entries.set(entry.node, { ...entry });
      changed = true;
    }
    if (changed) this.emit('change', this.all);
  }

  /** A CheckIn from before `node`'s latest check-out: the check-in it ended, or older. */
  private beforeCheckOut(m: CheckIn): boolean {
    const out = this.checkOuts.get(m.sender);
    if (!out) return false;
    if (out.checkInId === m.id) return true;
    return out.sentAt !== undefined && m.time !== undefined && m.time <= out.sentAt;
  }

  private apply(m: AppMessage): void {
    if (m.sender === this.ctx.client.myNodeNum) return;
    if (m.type === AppMessageType.CheckIn) {
      if (this.beforeCheckOut(m)) return;
      const prev = this.entries.get(m.sender);
      const now = this.ctx.now();
      const heardAt = m.time ? m.time * SECOND_MS : now;
      const entry: MemberCheckIn = {
        node: m.sender,
        mode: m.mode,
        checkInId: m.id,
        // A mode change keeps the original check-in time (unless the previous
        // check-in is from an earlier outing whose CheckOut we missed).
        since:
          prev && heardAt - prev.since < CORE_CONFIG.checkIn.sameOutingMs
            ? Math.min(prev.since, heardAt)
            : heardAt,
      };
      if (m.standId) entry.standId = m.standId;
      if (m.areaId) entry.areaId = m.areaId;
      if (m.pin) entry.pin = m.pin;
      if (m.until) entry.until = m.until * SECOND_MS;
      if (m.time) entry.sentAt = m.time;
      entry.heardAt = now;
      this.entries.set(m.sender, entry);
      this.emit('change', this.all);
    } else if (m.type === AppMessageType.CheckOut) {
      const open = this.entries.get(m.sender);
      // A late copy of an earlier outing's check-out never ends a newer check-in.
      const older =
        open !== undefined &&
        m.checkInId !== undefined &&
        m.checkInId !== open.checkInId &&
        m.time !== undefined &&
        open.sentAt !== undefined &&
        m.time < open.sentAt;
      if (older) return;
      this.checkOuts.delete(m.sender); // re-inserted: the map stays oldest first
      this.checkOuts.set(m.sender, {
        node: m.sender,
        ...(m.checkInId !== undefined ? { checkInId: m.checkInId } : {}),
        ...(m.time !== undefined ? { sentAt: m.time } : {}),
        heardAt: this.ctx.now(),
      });
      while (this.checkOuts.size > KEPT_SAFETY_RECORDS) {
        this.checkOuts.delete(this.checkOuts.keys().next().value!);
      }
      if (!open) return;
      this.entries.delete(m.sender);
      this.emit('change', this.all);
    }
  }
}
