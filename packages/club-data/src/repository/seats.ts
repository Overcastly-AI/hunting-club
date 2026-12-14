/**
 * Roster counters on the club item. `seats` counts admins + members (guests never
 * count toward the plan's member limit); `admins` counts admins (a club keeps at
 * least one). Every roster write updates them in the same transaction as the
 * member item, with conditions that enforce both rules.
 *
 * `behindAdmits` counts admissions of someone whose app is behind for Zone only
 * (appBehindForZoneOnly): each requires the club not under Zone only and bumps it, and
 * the switch to Zone only lands only on the count it read before the roster
 * (clubs.ts updateClub), so neither can slip past the other.
 */
import type { LocationPolicy, MemberRole } from '@huntclub/shared';
import { EXISTS, type TxItem } from '../db';
import { ClubDataError } from '../errors';
import { keys } from '../items';

export const SEAT_ATTRS = { seats: 'seats', admins: 'admins' } as const;
export const BEHIND_ADMITS = 'behindAdmits';
const ZONE_ONLY: LocationPolicy = 'zone';

const counts = (role: MemberRole) => ({
  seats: role === 'guest' ? 0 : 1,
  admins: role === 'admin' ? 1 : 0,
});

export const initialSeats = (role: MemberRole) => counts(role);

/**
 * The club-item update for a role change (`from` undefined = joining, `to`
 * undefined = leaving), or undefined when nothing on the club item changes. Removing
 * an admin requires another admin to remain; `seatLimit` caps seats when adding one;
 * `admitsBehind` (someone whose app is behind for Zone only joins or is restored)
 * requires the club not under Zone only and bumps `behindAdmits`.
 */
export function seatChange(
  clubId: string,
  change: { from?: MemberRole; to?: MemberRole; seatLimit?: number; admitsBehind?: boolean },
): TxItem | undefined {
  const before = change.from ? counts(change.from) : { seats: 0, admins: 0 };
  const after = change.to ? counts(change.to) : { seats: 0, admins: 0 };
  const dSeats = after.seats - before.seats;
  const dAdmins = after.admins - before.admins;
  const seatsMove = dSeats !== 0 || dAdmins !== 0;
  if (!seatsMove && !change.admitsBehind) return undefined;
  const sets: string[] = [];
  const conditions = [EXISTS];
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  if (seatsMove) {
    sets.push('#seats = #seats + :dSeats', '#admins = #admins + :dAdmins');
    conditions.push('attribute_exists(#seats)');
    Object.assign(names, { '#seats': SEAT_ATTRS.seats, '#admins': SEAT_ATTRS.admins });
    Object.assign(values, { ':dSeats': dSeats, ':dAdmins': dAdmins });
    if (dAdmins < 0) {
      conditions.push('#admins > :one');
      values[':one'] = 1;
    }
    if (dSeats > 0 && change.seatLimit !== undefined) {
      conditions.push('#seats < :seatLimit');
      values[':seatLimit'] = change.seatLimit;
    }
  }
  if (change.admitsBehind) {
    sets.push('#behind = if_not_exists(#behind, :zero) + :one');
    // A club with no policy stored shares exact locations (clubLocationPolicy).
    conditions.push('(attribute_not_exists(#policy) OR #policy <> :zoneOnly)');
    Object.assign(names, { '#behind': BEHIND_ADMITS, '#policy': 'locationPolicy' });
    Object.assign(values, { ':zero': 0, ':one': 1, ':zoneOnly': ZONE_ONLY });
  }
  return {
    update: keys.club(clubId),
    set: `SET ${sets.join(', ')}`,
    condition: conditions.join(' AND '),
    names,
    values,
  };
}

/** Seat-counter failures in a roster transaction become these errors. */
export function rosterError(
  seatFailed: boolean,
  change: { removingAdmin: boolean; addingSeat: boolean },
): ClubDataError {
  if (seatFailed && change.removingAdmin)
    return new ClubDataError('last_admin', 'a club must keep at least one admin');
  if (seatFailed && change.addingSeat) return new ClubDataError('club_full');
  return new ClubDataError('changed', 'the roster changed; retry');
}
