import { hasClubFeatures, verifyEntitlementToken } from '@huntclub/shared';
import { createContext, useContext } from 'react';

import { TRUSTED_ENTITLEMENT_KEYS } from './entitlementTrust';
import type { LocalClub } from './store';

/** Tokens already checked (a check is BigInt work; clubs load often), by keys, club and token. */
const checked = new Map<string, number | null>();

/**
 * When club features close (ms), from the signed entitlement token saved for the club, or null:
 * none saved, or not one the club API signed for this club (edited or copied on the phone).
 * The last token verified stays saved through syncs that fail, so features stay open offline
 * until it expires.
 */
export function verifiedFeaturesUntil(
  clubId: string,
  token: string | null,
  trustedKeys: readonly string[] = TRUSTED_ENTITLEMENT_KEYS,
): number | null {
  if (token === null) return null;
  const key = `${trustedKeys.join(',')} ${clubId} ${token}`;
  let until = checked.get(key);
  if (until === undefined) {
    const claims = verifyEntitlementToken(token, clubId, trustedKeys);
    until = claims ? Date.parse(claims.featuresUntil) : null;
    checked.set(key, until);
  }
  return until;
}

/**
 * A club's entitlement as cached on this phone, so club features work offline
 * (docs/SPEC.md, "Clubs and subscriptions"): the club API's signed entitlement token
 * (subscription status, paid-through date plus grace; one rule, `entitlementFor` in
 * @huntclub/shared) from the last sync, checked on the phone (verifiedFeaturesUntil).
 */
export type ClubEntitlement = {
  clubId: string;
  clubName: string;
  /** Paid-through date plus grace (epoch ms). Club features freeze after this. */
  featuresUntil: number;
};

/** The cached entitlement of a synced club, or null (never synced, or not paid). */
export function entitlementOf(club: LocalClub): ClubEntitlement | null {
  return club.featuresUntil === null
    ? null
    : { clubId: club.id, clubName: club.name, featuresUntil: club.featuresUntil };
}

/**
 * Whether this phone's club admin tools are open for the club (Edit club map): its admin, while
 * its cached entitlement is on. Works offline; members never get them. (The clubhouse board is
 * every member's while the plan is on: BoardEntryRow.)
 */
export function adminToolsOpen(club: LocalClub, now: number): boolean {
  return club.role === 'admin' && hasClubFeatures(entitlementOf(club), now);
}

/** Null for free users and before a club has synced. Filled by ClubProvider. */
export const ClubEntitlementContext = createContext<ClubEntitlement | null>(null);

export function useClubEntitlement(): ClubEntitlement | null {
  return useContext(ClubEntitlementContext);
}
