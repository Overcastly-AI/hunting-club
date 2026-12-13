/**
 * Check-in (docs/SPEC.md "Ways to hunt").
 *
 * - CheckInController: our own check-in. One open check-in at a time; the
 *   mode can change without checking out; each check-in or mode change sends
 *   a CheckIn app message, check-out sends CheckOut. Location is shared only
 *   while checked in, or while our Ask for a Hand is open (`sharingLocation`). A club place
 *   that gets a new mesh id (renumber) is announced again under it.
 * - Location privacy (docs/SPEC.md "Location privacy"): what the check-in shares follows the
 *   club's policy and the hunter's Show my exact location (LocationPrivacy, privacy.ts). Under
 *   Zone only a CheckIn says only the mode, property and zone (`share = zone`), never a pin or a
 *   stand, and the radio sends no position (`sharingLocation` false) unless an Ask for a Hand is
 *   open. A change of what we share sends a fresh CheckIn at once; a policy change to Zone only
 *   applies at once, one back to Exact only from the next check-in.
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
  LOCATION_SHARE_CODES,
  LOCATION_SHARE_KEYS,
  randomUint32,
  type AppMessage,
  type CheckIn,
  type LatLon,
  type SendHandle,
  type Unsubscribe,
  type ZonePresence,
} from '@huntclub/mesh';
import {
  DEFAULT_LOCATION_POLICY,
  checkInShare,
  policyInForce,
  sendsPosition,
  type LocationPolicy,
} from '@huntclub/shared';
import {
  RADIO_NOT_CONNECTED,
  resolveContext,
  unixSeconds,
  type CoreContext,
  type ResolvedContext,
} from './context';
import { CORE_CONFIG, KEPT_SAFETY_RECORDS, MINUTE_MS, SECOND_MS } from './config';
import { LocationPrivacy } from './privacy';
import { onOurClock } from './position';
import type { Heard, HeardFilter, PartyOfPacket } from './heardIn';

/** Where the hunter is. Stand and zone are club-only modes. */
export type Placement =
  | { mode: CheckInMode.Stand; standId: number; pin?: LatLon }
  | { mode: CheckInMode.Zone; zoneId: number; pin?: LatLon }
  | { mode: CheckInMode.Spot; pin: LatLon; name?: string }
  | { mode: CheckInMode.Moving; pin?: LatLon; zoneId?: number };

/**
 * Where a hunter is on the club's ground, by mesh id: what a zone-only CheckIn and ZonePresence
 * carry. Both absent: off every property.
 */
export interface ZoneWhere {
  propertyId?: number;
  zoneId?: number;
}

/** Two places are the same property and zone. */
export const sameZoneWhere = (a: ZoneWhere | undefined, b: ZoneWhere | undefined): boolean =>
  (a?.propertyId ?? 0) === (b?.propertyId ?? 0) && (a?.zoneId ?? 0) === (b?.zoneId ?? 0);

/** The property and zone fields of `where` that are set (ids are never 0). */
export const zoneWhereFields = (where: ZoneWhere | undefined): ZoneWhere => ({
  ...(where?.propertyId ? { propertyId: where.propertyId } : {}),
  ...(where?.zoneId ? { zoneId: where.zoneId } : {}),
});

/**
 * Where a placement is on the club's ground, worked out on the phone (`placeAt` of the stand,
 * the spot's pin or the freshest local fix). The app provides it; absent outside a club.
 * Undefined when the phone can't tell (on the move with no fix yet).
 */
export type ZoneOf = (placement: Placement) => ZoneWhere | undefined;

/**
 * Where a placement is, as a zone-only message says it (a CheckIn, a harvest share): what
 * `zoneOf` found, else the zone the placement names, if any.
 */
export function zoneWhereOf(placement: Placement, zoneOf: ZoneOf | undefined): ZoneWhere {
  return knownZoneWhere(placement, zoneOf) ?? {};
}

/**
 * `zoneWhereOf` when the phone knows: undefined, not off every property, when `zoneOf` can't
 * tell and the placement names no zone (on the move with no fix yet).
 */
export function knownZoneWhere(
  placement: Placement,
  zoneOf: ZoneOf | undefined,
): ZoneWhere | undefined {
  const found = zoneOf?.(placement);
  if (found) return zoneWhereFields(found);
  return 'zoneId' in placement && placement.zoneId ? { zoneId: placement.zoneId } : undefined;
}

/** Modes that need the club's stand or zone list. */
export const CLUB_ONLY_MODES: readonly CheckInMode[] = [CheckInMode.Stand, CheckInMode.Zone];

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
  /**
   * The club policy this check-in follows (policyInForce): the one it started under, narrowed to
   * Zone only the moment the club changed to it. Absent on one kept before Milestone 17: exact.
   */
  policy?: LocationPolicy;
  /** What our latest CheckIn said we share. Absent on one kept before Milestone 17: exact. */
  share?: LocationPolicy;
  /** Sharing zone only: the property and zone our latest CheckIn or ZonePresence said. */
  where?: ZoneWhere;
}

export class CheckInError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CheckInError';
  }
}

export interface CheckInEvents {
  change: OpenCheckIn | null;
  /**
   * Position sharing (the radio's and the phone's own fix) switched on or off: on while checked
   * in and sharing exact, or with an Ask for a Hand open (checked in or not); off otherwise
   * (`sharingLocation`).
   */
  locationSharing: boolean;
}

export interface CheckInOptions {
  /** Club members can use At a stand and In a zone. Default false (free party). */
  clubModes?: boolean;
  /** The club's policy, Show my exact location and an open Ask for a Hand. Default: exact. */
  privacy?: LocationPrivacy;
  /**
   * Where a placement is on the club's ground, worked out on the phone (`placeAt` of the stand,
   * the spot's pin or the freshest local fix): what a zone-only CheckIn says. Default: the zone
   * the placement names, if any.
   */
  zoneOf?: ZoneOf;
}

/**
 * Club places whose mesh id changed (old id to new id), by kind. A stand or zone made on a phone
 * offline proposes a derived id (@huntclub/shared meshIds.ts); the club API counts a new one out
 * when another place claimed it first.
 */
export interface MeshIdRenumbering {
  stands?: ReadonlyMap<number, number>;
  zones?: ReadonlyMap<number, number>;
}

export class CheckInController extends Emitter<CheckInEvents> {
  private readonly ctx: ResolvedContext;
  private readonly clubModes: boolean;
  /** The policy, Show my exact location and Ask for a Hand this check-in follows. */
  readonly privacy: LocationPrivacy;
  private readonly zoneOf: CheckInOptions['zoneOf'];
  private open: OpenCheckIn | null = null;
  /** Waiting for the radio to announce a renumbered check-in (renumber). */
  private offReady: Unsubscribe | undefined;
  private readonly offPrivacy: Unsubscribe;
  /** What `locationSharing` said last. */
  private sharing = false;
  /** Our latest CheckOut (endedHere): sent this run, or kept from before a relaunch. */
  private lastOut: OwnCheckOut | undefined;

  constructor(ctx: CoreContext, opts: CheckInOptions = {}) {
    super();
    this.ctx = resolveContext(ctx);
    this.clubModes = opts.clubModes ?? false;
    this.privacy = opts.privacy ?? new LocationPrivacy();
    this.zoneOf = opts.zoneOf;
    this.offPrivacy = this.privacy.on('change', () => this.followPrivacy());
  }

  get current(): OpenCheckIn | null {
    return this.open;
  }

  /**
   * Whether something about our check-in `checkInId`, sent at `time` (Unix seconds), is about one
   * we have checked out of since (endedByCheckOut, the rule the board uses for others): a late
   * OverdueAlert about us like that is history, never about the check-in open now.
   */
  endedHere(checkInId: number | undefined, time: number | undefined): boolean {
    return this.lastOut !== undefined && endedByCheckOut(this.lastOut, checkInId, time);
  }

  /** Our latest CheckOut, to keep on the phone (core's SafetyKeeper), if we checked out. */
  get lastCheckOut(): OwnCheckOut | undefined {
    return this.lastOut && { ...this.lastOut };
  }

  /**
   * Takes back our latest CheckOut from before the app was relaunched or the radio linked again
   * (core's SafetyKeeper), so a late OverdueAlert about the check-in it ended is still history
   * (endedHere). One sent since is newer and is kept.
   */
  restoreCheckOut(out: OwnCheckOut): void {
    this.lastOut ??= { ...out };
  }

  /** What our check-in shares (exact, or zone only), or null when not checked in. */
  get share(): LocationPolicy | null {
    return this.open ? (this.open.share ?? DEFAULT_LOCATION_POLICY) : null;
  }

  /**
   * Our position goes out (the radio's on the hunt channel, the phone's own fix): while checked in
   * and sharing exact, and while our Ask for a Hand is open, checked in or not (it shares our
   * exact location until it ends).
   */
  get sharingLocation(): boolean {
    const share = this.share;
    return share === null ? this.privacy.helpOpen : sendsPosition(share, this.privacy.helpOpen);
  }

  /**
   * The club went back to Exact while this check-in shares zone only: it keeps sharing zone only
   * until the next check-in (POLICY_WIDENED_NOTICE).
   */
  get policyWaiting(): boolean {
    return this.open?.policy === 'zone' && this.privacy.policy !== 'zone';
  }

  /**
   * Sharing zone only, the phone found us in another property or zone (ZonePresenceSender, after
   * the dwell rule): what "Your club sees" says from now on. Sends nothing itself.
   */
  movedTo(where: ZoneWhere): void {
    if (!this.open || this.share !== 'zone') return;
    this.open = { ...this.open, where: zoneWhereFields(where) };
    this.emit('change', this.open);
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
   * Our open check-in names a stand or zone whose mesh id changed: sends a fresh CheckIn under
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
    const zoneId = 'zoneId' in p ? changed(p.zoneId, ids.zones) : undefined;
    if (standId === undefined && zoneId === undefined) return null;
    const placement = {
      ...p,
      ...(standId === undefined ? {} : { standId }),
      ...(zoneId === undefined ? {} : { zoneId }),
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

  /** Stops waiting for the radio and following the privacy settings (these services are going). */
  dispose(): void {
    this.stopWaiting();
    this.offPrivacy();
  }

  /**
   * The policy, Show my exact location or an Ask for a Hand changed: what our open check-in
   * shares follows at once (a fresh CheckIn when it changed: one that now says zone makes every
   * phone drop our dot), and position sharing switches with it.
   */
  private followPrivacy(): void {
    const open = this.open;
    if (open) {
      const { policy, share } = this.sharingFor(open);
      if (share !== this.share) {
        if (this.ctx.client.myNodeNum) {
          this.send(open.placement, open.until);
        } else {
          this.open = { ...open, ...this.shared(open.placement, policy, share, open) };
          this.emit('change', this.open);
          this.announceWhenReady();
        }
      } else if (policy !== (open.policy ?? DEFAULT_LOCATION_POLICY)) {
        this.open = { ...open, policy };
        this.emit('change', this.open);
      }
    }
    this.syncSharing();
  }

  /** The policy a check-in follows now and what it shares under it (a new one: the club's). */
  private sharingFor(prev: OpenCheckIn | null): { policy: LocationPolicy; share: LocationPolicy } {
    const policy = prev
      ? policyInForce(prev.policy ?? DEFAULT_LOCATION_POLICY, this.privacy.policy)
      : this.privacy.policy;
    return { policy, share: checkInShare(policy, this.privacy.showExact) };
  }

  /**
   * The privacy fields of an open check-in sharing `share` at `placement`. Sharing zone only, where
   * the phone can't tell (on the move with no fix yet), the zone our last check-in said is kept
   * (a stand to On the move after a deer): never "Off the property" for want of a fix.
   */
  private shared(
    placement: Placement,
    policy: LocationPolicy,
    share: LocationPolicy,
    prev: OpenCheckIn | null,
  ): Pick<OpenCheckIn, 'policy' | 'share' | 'where'> {
    const where =
      share === 'zone' ? (knownZoneWhere(placement, this.zoneOf) ?? prev?.where) : undefined;
    return { policy, share, ...(where ? { where } : {}) };
  }

  /** Says `locationSharing` when it changed. */
  private syncSharing(): void {
    const now = this.sharingLocation;
    if (now === this.sharing) return;
    this.sharing = now;
    this.emit('locationSharing', now);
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
    const prev = this.open;
    const { policy, share } = this.sharingFor(prev);
    const privacy = this.shared(placement, policy, share, prev);
    const message: CheckIn = {
      type: AppMessageType.CheckIn,
      id: messageId,
      sender: client.myNodeNum,
      time: unixSeconds(t),
      // Zone only: the mode, property and zone; never a pin or a stand.
      ...(share === 'zone' ? zoneWhereFields(privacy.where) : wirePlacement(placement)),
      mode: placement.mode,
      share: LOCATION_SHARE_CODES[share],
    };
    if (until !== undefined) message.until = unixSeconds(until);
    const handle = client.sendAppMessage(message);
    this.open = {
      placement,
      messageId,
      checkedInAt: prev?.checkedInAt ?? t,
      modeSince: prev && prev.placement.mode === placement.mode ? prev.modeSince : t,
      ...privacy,
    };
    if (until !== undefined) this.open.until = until;
    this.emit('change', this.open);
    this.syncSharing();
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
    // A policy learned meanwhile (Zone only) applies to it at once.
    this.followPrivacy();
    return true;
  }

  /** Checks out and stops sharing location. */
  checkOut(): SendHandle {
    if (!this.open) throw new CheckInError('Not checked in');
    const { client, random, now } = this.ctx;
    const out: OwnCheckOut = { checkInId: this.open.messageId, sentAt: unixSeconds(now()) };
    const handle = client.sendAppMessage({
      type: AppMessageType.CheckOut,
      id: randomUint32(random),
      sender: client.myNodeNum,
      time: out.sentAt,
      checkInId: out.checkInId,
    });
    this.lastOut = out;
    this.open = null;
    this.emit('change', null);
    this.syncSharing();
    return handle;
  }

  private validate(p: Placement): void {
    if (!this.ctx.client.myNodeNum) throw new CheckInError(RADIO_NOT_CONNECTED);
    if (CLUB_ONLY_MODES.includes(p.mode) && !this.clubModes) {
      throw new CheckInError('At a stand and In a zone need a club');
    }
    const problem = placementProblem(p);
    if (problem) throw new CheckInError(problem);
  }
}

/**
 * What a placement lacks for its mode (a stand, a zone, a spot's location), or undefined when it
 * is whole. Checked at check-in, and on a check-in read back from the phone (safetyStore.ts).
 */
export function placementProblem(p: Placement): string | undefined {
  if (p.mode === CheckInMode.Stand && !p.standId) return 'Pick a stand';
  if (p.mode === CheckInMode.Zone && !p.zoneId) return 'Pick a zone';
  if (p.mode === CheckInMode.Spot && !p.pin) return 'A spot needs a location';
  return undefined;
}

/** The parts of a Placement that go on the wire (the spot name stays on the phone). */
/** The stand, zone and pin a placement (ours, or another member's check-in) says, as sent. */
export function wirePlacement(
  p: Placement | Pick<MemberCheckIn, 'standId' | 'zoneId' | 'pin'>,
): Pick<CheckIn, 'standId' | 'zoneId' | 'pin'> {
  const out: Pick<CheckIn, 'standId' | 'zoneId' | 'pin'> = {};
  if ('standId' in p && p.standId) out.standId = p.standId;
  if ('zoneId' in p && p.zoneId) out.zoneId = p.zoneId;
  if (p.pin) out.pin = p.pin;
  return out;
}

/** Someone else's open check-in, as heard over the mesh. */
export interface MemberCheckIn {
  node: number;
  mode: CheckInMode;
  standId?: number;
  zoneId?: number;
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
  /**
   * When this phone first heard this outing's CheckIn (ms, this phone's clock), kept across mode
   * changes: where its positions start (position.ts). Absent in one kept before it was.
   */
  outingHeardAt?: number;
  /** What they share (their latest CheckIn's `share`); absent from an older app: exact. */
  share?: LocationPolicy;
  /** Sharing zone only: the property they are on (mesh id); absent off every property. */
  propertyId?: number;
  /** Sharing zone only: when this phone last heard their zone (CheckIn or ZonePresence, ms). */
  zoneHeardAt?: number;
  /** Sharing zone only: their latest zone's own time (Unix seconds): a later one wins. */
  zoneSentAt?: number;
  /**
   * They went from zone only back to exact at this time (ms, this phone's clock): a position
   * heard before it is from while they shared zone only and is never drawn.
   */
  positionsFrom?: number;
  /** The party their latest CheckIn was heard in (heardIn.ts); absent in one kept before it was. */
  party?: string;
}

/** A check-in as something heard (heardIn.ts): one kept without its hearing time, by `since`. */
export const checkInHeard = (entry: MemberCheckIn): Heard => ({
  ...entry,
  heardAt: entry.heardAt ?? entry.since,
});

/**
 * Whether the map may draw `entry`'s position heard at `heardAt`: never while they share zone only
 * (unless their Ask for a Hand is open: `helpOpen`), nor one heard while they did.
 */
export function positionShown(
  entry: Pick<MemberCheckIn, 'share' | 'positionsFrom'>,
  heardAt: number,
  helpOpen = false,
): boolean {
  if (helpOpen) return true;
  if (entry.share === 'zone') return false;
  return entry.positionsFrom === undefined || heardAt >= entry.positionsFrom;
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
  /** The party it was heard in (heardIn.ts); absent in one kept before it was. */
  party?: string;
}

/** Our own CheckOut: the check-in it ended and its time (Unix seconds), both always sent. */
export type OwnCheckOut = Required<Pick<MemberCheckOut, 'checkInId' | 'sentAt'>>;

/**
 * Whether check-out `out` ended something of that hunter's (a check-in, or an Ask for a Hand made
 * during it) from check-in `checkInId`, sent at `time` (Unix seconds): the check-in it ended, or
 * sent at or before it. Neither known: not ended (a late, older check-out never ends a newer one).
 */
export function endedByCheckOut(
  out: Pick<MemberCheckOut, 'checkInId' | 'sentAt'>,
  checkInId: number | undefined,
  time: number | undefined,
): boolean {
  if (checkInId !== undefined && out.checkInId === checkInId) return true;
  return out.sentAt !== undefined && time !== undefined && time <= out.sentAt;
}

/** Open check-ins of other members, kept from CheckIn / CheckOut messages. */
export class CheckInBoard extends Emitter<{ change: MemberCheckIn[] }> {
  private readonly ctx: ResolvedContext;
  private readonly entries = new Map<number, MemberCheckIn>();
  /** Each member's latest check-out, oldest first. */
  private readonly checkOuts = new Map<number, MemberCheckOut>();
  private offs: Unsubscribe[] = [];

  /** `partyOf` notes the party each check-in and check-out was heard in (none: not noted). */
  constructor(ctx: CoreContext, partyOf?: PartyOfPacket) {
    super();
    this.ctx = resolveContext(ctx);
    this.offs.push(this.ctx.client.on('appMessage', (e) => this.apply(e.message, partyOf?.(e))));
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

  /**
   * Forgets the check-ins and check-outs heard that `which` picks (default: all of them): the
   * hunter left the group they were heard in (a party), whose check-outs this phone no longer
   * hears (core's SafetyKeeper.leaveGroup). Returns whose check-ins went.
   */
  clear(which: HeardFilter = () => true): number[] {
    const gone = this.all.filter((entry) => which(checkInHeard(entry))).map((e) => e.node);
    gone.forEach((node) => this.entries.delete(node));
    const outs = [...this.checkOuts.values()].filter(which);
    outs.forEach((out) => this.checkOuts.delete(out.node));
    if (gone.length || outs.length) this.emit('change', this.all);
    return gone;
  }

  /**
   * A zone-only hunter's ZonePresence: their property and zone now. Only for an open check-in
   * that shares zone only, and the latest by its own time wins (a slow relay never moves them
   * back).
   */
  private applyZonePresence(m: ZonePresence): void {
    const entry = this.entries.get(m.sender);
    if (!entry || entry.share !== 'zone') return;
    if (m.time !== undefined && entry.zoneSentAt !== undefined && m.time < entry.zoneSentAt) return;
    const { propertyId: _p, zoneId: _z, ...rest } = entry;
    const next: MemberCheckIn = { ...rest, ...zoneWhereFields(m), zoneHeardAt: this.ctx.now() };
    if (m.time !== undefined) next.zoneSentAt = m.time;
    this.entries.set(m.sender, next);
    this.emit('change', this.all);
  }

  /**
   * Whether something about `node`'s check-in `checkInId`, sent at `time` (Unix seconds), is from
   * before their latest check-out: the check-in it ended, or older. A late CheckIn or
   * OverdueAlert like that is history, never news.
   */
  beforeCheckOut(node: number, checkInId: number | undefined, time: number | undefined): boolean {
    const out = this.checkOuts.get(node);
    return out !== undefined && endedByCheckOut(out, checkInId, time);
  }

  private apply(m: AppMessage, party: string | undefined): void {
    if (m.sender === this.ctx.client.myNodeNum) return;
    if (m.type === AppMessageType.CheckIn) {
      if (this.beforeCheckOut(m.sender, m.id, m.time)) return;
      const prev = this.entries.get(m.sender);
      // A slow relay's older CheckIn never undoes a newer one (where they are, what they share).
      if (m.time !== undefined && prev?.sentAt !== undefined && m.time < prev.sentAt) return;
      const now = this.ctx.now();
      // Their check-in time, unless their clock is off ours (then when we heard it): the overdue
      // deadline is the first sunset after it.
      const heardAt = m.time ? onOurClock(m.time * SECOND_MS, now) : now;
      // A mode change keeps the original check-in time (unless the previous
      // check-in is from an earlier outing whose CheckOut we missed).
      const sameOuting = prev && heardAt - prev.since < CORE_CONFIG.checkIn.sameOutingMs;
      const entry: MemberCheckIn = {
        node: m.sender,
        mode: m.mode,
        checkInId: m.id,
        since: sameOuting ? Math.min(prev.since, heardAt) : heardAt,
      };
      const outingHeardAt = sameOuting ? prev.outingHeardAt : now;
      if (outingHeardAt !== undefined) entry.outingHeardAt = outingHeardAt;
      const share = (m.share && LOCATION_SHARE_KEYS[m.share]) || DEFAULT_LOCATION_POLICY;
      if (share === 'zone') {
        // Only the property and zone: a pin or stand sent anyway (a damaged or foreign
        // message) is never kept, and the last position heard from them is forgotten.
        Object.assign(entry, zoneWhereFields(m), { share, zoneHeardAt: now });
        if (m.time) entry.zoneSentAt = m.time;
        this.ctx.client.forgetPosition(m.sender);
      } else {
        if (m.standId) entry.standId = m.standId;
        if (m.zoneId) entry.zoneId = m.zoneId;
        if (m.pin) entry.pin = m.pin;
        if (m.share) entry.share = share;
        const fromZone = prev?.share === 'zone' ? now : prev?.positionsFrom;
        if (fromZone !== undefined && entry.since === prev?.since) entry.positionsFrom = fromZone;
      }
      if (m.until) entry.until = m.until * SECOND_MS;
      if (m.time) entry.sentAt = m.time;
      entry.heardAt = now;
      if (party !== undefined) entry.party = party;
      this.entries.set(m.sender, entry);
      this.emit('change', this.all);
    } else if (m.type === AppMessageType.ZonePresence) {
      this.applyZonePresence(m);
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
        ...(party !== undefined ? { party } : {}),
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
