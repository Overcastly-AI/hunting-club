/**
 * What our open check-in shares under the club's location policy (openCheckIn.ts), and the CheckIn
 * it sends.
 */
import { AppMessageType, LOCATION_SHARE_CODES, type CheckIn } from '@huntclub/mesh';
import {
  DEFAULT_LOCATION_POLICY,
  checkInShare,
  policyInForce,
  type LocationPolicy,
} from '@huntclub/shared';
import type { OpenCheckIn } from './openCheckIn';
import type { LocationPrivacy } from './privacy';
import {
  knownZoneWhere,
  wirePlacement,
  zoneWhereFields,
  type Placement,
  type ZoneOf,
} from './placement';

/**
 * The policy a check-in follows now and what it shares under it (a new one, `prev` null: the
 * club's).
 */
export function sharingFor(
  prev: OpenCheckIn | null,
  privacy: LocationPrivacy,
): { policy: LocationPolicy; share: LocationPolicy } {
  const policy = prev
    ? policyInForce(prev.policy ?? DEFAULT_LOCATION_POLICY, privacy.policy)
    : privacy.policy;
  return { policy, share: checkInShare(policy, privacy.showExact) };
}

/**
 * The privacy fields of an open check-in sharing `share` at `placement`. Sharing zone only, where
 * the phone can't tell (on the move with no fix yet), the zone our last check-in said is kept
 * (a stand to On the move after a deer): never "Off the property" for want of a fix.
 */
export function sharedFields(
  placement: Placement,
  sharing: { policy: LocationPolicy; share: LocationPolicy },
  prev: OpenCheckIn | null,
  zoneOf: ZoneOf | undefined,
): Pick<OpenCheckIn, 'where'> & { policy: LocationPolicy; share: LocationPolicy } {
  const { policy, share } = sharing;
  const where = share === 'zone' ? (knownZoneWhere(placement, zoneOf) ?? prev?.where) : undefined;
  return { policy, share, ...(where ? { where } : {}) };
}

/**
 * The CheckIn our check-in at `placement` sends, sharing what `privacy` says (kept in the safety
 * outbox, which sends it from our node).
 */
export function checkInMessage(
  head: Pick<CheckIn, 'id' | 'time'>,
  placement: Placement,
  privacy: Pick<OpenCheckIn, 'where'> & { share: LocationPolicy },
): Omit<CheckIn, 'sender'> {
  return {
    type: AppMessageType.CheckIn,
    ...head,
    // Zone only: the mode, property and zone; never a pin or a stand.
    ...(privacy.share === 'zone' ? zoneWhereFields(privacy.where) : wirePlacement(placement)),
    mode: placement.mode,
    share: LOCATION_SHARE_CODES[privacy.share],
  };
}
