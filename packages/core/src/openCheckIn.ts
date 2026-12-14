/**
 * Our own open check-in as CheckInController keeps it, its events and options, and what it shares
 * under the club's location policy.
 *
 * Location privacy (docs/SPEC.md "Location privacy"): what the check-in shares follows the club's
 * policy and the hunter's Show my exact location (LocationPrivacy, privacy.ts). Under Zone only a
 * CheckIn says only the mode, property and zone (`share = zone`), never a pin or a stand, and the
 * radio sends no position (`sharingLocation` false) unless an Ask for a Hand is open. A change of
 * what we share sends a fresh CheckIn at once; a policy change to Zone only applies at once, one
 * back to Exact only from the next check-in.
 */
import { AppMessageType, LOCATION_SHARE_CODES, type CheckIn } from '@huntclub/mesh';
import {
  DEFAULT_LOCATION_POLICY,
  checkInShare,
  policyInForce,
  type LocationPolicy,
} from '@huntclub/shared';
import type { LocationPrivacy } from './privacy';
import {
  knownZoneWhere,
  wirePlacement,
  zoneWhereFields,
  type Placement,
  type ZoneOf,
  type ZoneWhere,
} from './placement';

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

/** The CheckIn our check-in at `placement` sends, sharing what `privacy` says. */
export function checkInMessage(
  head: Pick<CheckIn, 'id' | 'sender' | 'time'>,
  placement: Placement,
  privacy: Pick<OpenCheckIn, 'where'> & { share: LocationPolicy },
): CheckIn {
  return {
    type: AppMessageType.CheckIn,
    ...head,
    // Zone only: the mode, property and zone; never a pin or a stand.
    ...(privacy.share === 'zone' ? zoneWhereFields(privacy.where) : wirePlacement(placement)),
    mode: placement.mode,
    share: LOCATION_SHARE_CODES[privacy.share],
  };
}
