/**
 * Our own open check-in as CheckInController keeps it, and its events and options. What it shares
 * under the club's location policy is worked out in checkInSharing.ts.
 *
 * Location privacy (docs/SPEC.md "Location privacy"): what the check-in shares follows the club's
 * policy and the hunter's Show my exact location (LocationPrivacy, privacy.ts). Under Zone only a
 * CheckIn says only the mode, property and zone (`share = zone`), never a pin or a stand, and the
 * radio sends no position (`sharingLocation` false) unless an Ask for a Hand is open. A change of
 * what we share sends a fresh CheckIn at once; a policy change to Zone only applies at once, one
 * back to Exact only from the next check-in.
 */
import type { LocationPolicy } from '@huntclub/shared';
import type { LocationPrivacy } from './privacy';
import type { Placement, ZoneOf, ZoneWhere } from './placement';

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
