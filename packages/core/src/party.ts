/**
 * Party rules (docs/SPEC.md "Free vs Club").
 *
 * The 3-person cap on free parties is enforced by the app: the party QR code
 * stops being shown and the app refuses to join a full party. It is a soft
 * limit (a stock Meshtastic client with the key can still listen).
 */

import { FIRMWARE_NODE_INFO_BROADCAST_SECS } from '@huntclub/mesh';
import { SECOND_MS } from '@huntclub/shared';
import { FREE_PARTY_MAX_MEMBERS } from '@huntclub/shared/pricing';

/** Maximum people in a free hunting party (one source: @huntclub/shared/pricing). */
export { FREE_PARTY_MAX_MEMBERS };

/** NodeInfo broadcasts a party member's radio may miss in a row and still count as there. */
const MISSED_NODE_INFOS = 3;

/**
 * A party member whose radio has not been heard on the party channel for this long has gone: it
 * no longer counts toward the cap, "Delivered to N of M" or the party's size, and can be removed
 * from the list (9 h). Every radio in a party has the hunt radio profile, which keeps its NodeInfo
 * interval at most the firmware default (3 h), so a radio that is on sends one at least that often,
 * checked in or not. One lost broadcast on a busy LoRa channel is common and two can happen;
 * three in a row means the radio is off or out of range for good. A hunter who went home at
 * sunset has gone by the small hours, so the party can take someone else the next morning.
 * The same rule on every phone: it reads only when each radio was last heard.
 */
export const PARTY_MEMBER_GONE_MS =
  MISSED_NODE_INFOS * FIRMWARE_NODE_INFO_BROADCAST_SECS.default * SECOND_MS;

/** Whether a member last heard at `lastHeard` still counts as in the party at `now`. */
export const isCurrentMember = (lastHeard: number, now: number): boolean =>
  now - lastHeard < PARTY_MEMBER_GONE_MS;

export class PartyFullError extends Error {
  constructor(readonly limit: number) {
    super(`This party is full (${limit} people max)`);
    this.name = 'PartyFullError';
  }
}

/**
 * Whether one more person may join. `limit` defaults to the free-party cap;
 * pass `null` for groups without a cap (club parties: open decision 2).
 */
export function canJoinParty(
  memberCount: number,
  limit: number | null = FREE_PARTY_MAX_MEMBERS,
): boolean {
  return limit === null || memberCount < limit;
}

/** Throws PartyFullError when the party is full. */
export function assertCanJoinParty(
  memberCount: number,
  limit: number | null = FREE_PARTY_MAX_MEMBERS,
): void {
  if (!canJoinParty(memberCount, limit)) throw new PartyFullError(limit!);
}

/**
 * The party QR code is shown only while someone else can still join.
 * @alias canJoinParty
 */
export const shouldShowPartyQr = canJoinParty;
