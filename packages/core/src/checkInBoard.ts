/**
 * CheckInBoard: everyone else's open check-ins, from the CheckIn/CheckOut messages we hear.
 * Overdue detection and the map read it. A check-out is remembered, so a CheckIn from before it (a
 * slow relay, a radio replaying its queue after a reconnect, a check-in kept from before a
 * relaunch) never puts the hunter back: location is shared only while checked in.
 */
import {
  AppMessageType,
  Emitter,
  LOCATION_SHARE_KEYS,
  type AppMessage,
  type CheckIn,
  type CheckOut,
  type Unsubscribe,
  type ZonePresence,
} from '@huntclub/mesh';
import { DEFAULT_LOCATION_POLICY } from '@huntclub/shared';
import { resolveContext, type CoreContext, type ResolvedContext } from './context';
import { CORE_CONFIG, KEPT_SAFETY_RECORDS, SECOND_MS } from './config';
import { onOurClock } from './position';
import type { HeardFilter, PartyOfPacket } from './heardIn';
import {
  checkInHeard,
  endedByCheckOut,
  type MemberCheckIn,
  type MemberCheckOut,
} from './memberCheckIn';
import { zoneWhereFields } from './placement';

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
      this.applyCheckIn(m, party);
    } else if (m.type === AppMessageType.ZonePresence) {
      this.applyZonePresence(m);
    } else if (m.type === AppMessageType.CheckOut) {
      this.applyCheckOut(m, party);
    }
  }

  private applyCheckIn(m: CheckIn, party: string | undefined): void {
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
    this.applyShare(entry, m, prev, now);
    if (m.until) entry.until = m.until * SECOND_MS;
    if (m.time) entry.sentAt = m.time;
    entry.heardAt = now;
    if (party !== undefined) entry.party = party;
    this.entries.set(m.sender, entry);
    this.emit('change', this.all);
  }

  /** What a CheckIn shares, onto its entry: zone only, or exact with its stand, zone and pin. */
  private applyShare(
    entry: MemberCheckIn,
    m: CheckIn,
    prev: MemberCheckIn | undefined,
    now: number,
  ): void {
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
  }

  private applyCheckOut(m: CheckOut, party: string | undefined): void {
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
