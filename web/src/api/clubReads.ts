// What the club service last answered, kept a short while (CLUB_READS_KEPT_MS) so the next page
// opens on it with no request: walking the nav asks for the club, its plan and its lists once,
// not once per page and per part of a page (UI review 2026-12-17, job X04). The pages' own cache
// (queryCache, stale-while-revalidate) shows what they last showed at once; this decides whether
// the load behind it goes to the network. Each answer is keyed by the call and its arguments, so
// by club (the club id is every club call's first argument). Any change through the client,
// whether it goes through or not, drops everything kept, as does a club switch, sign-out and a
// page's reload (Try again, Check again, a poll: forgetClubReads). In memory only, for this tab.

import type { ClubApiClient } from '@huntclub/shared';

/** How long an answer is kept for the next page: long enough for a walk through the nav. */
export const CLUB_READS_KEPT_MS = 30_000;

/**
 * Every call of the client: `kept` (a read the pages share, kept a while), `read` (a read never
 * kept: the club key, an address search, the operator's pages, an invite or entitlement) or
 * `change`. A new call has to be placed here (the type checks every call is).
 */
const CALLS = {
  listPlans: 'kept',
  listMyClubs: 'kept',
  getClub: 'kept',
  listMembers: 'kept',
  listInvites: 'kept',
  listProperties: 'kept',
  listStands: 'kept',
  listZones: 'kept',
  listHarvests: 'kept',
  listMapPacks: 'kept',
  getSubscription: 'kept',
  getOperatorStatus: 'kept',
  // The club key is never kept in memory longer than it is used.
  getClubSecret: 'read',
  getEntitlement: 'read',
  geocodeAddress: 'read',
  listContactMessages: 'read',
  getSiteVisits: 'read',
  listCompPlans: 'read',
  deleteMyAccount: 'change',
  createClub: 'change',
  deleteClub: 'change',
  updateClub: 'change',
  updateMemberProfile: 'change',
  setMemberAccess: 'change',
  removeMember: 'change',
  createInvite: 'change',
  revokeInvite: 'change',
  redeemInvite: 'change',
  createProperty: 'change',
  updateProperty: 'change',
  deleteProperty: 'change',
  createStand: 'change',
  updateStand: 'change',
  deleteStand: 'change',
  createZone: 'change',
  updateZone: 'change',
  deleteZone: 'change',
  createHarvest: 'change',
  updateHarvest: 'change',
  startCheckout: 'change',
  openBillingPortal: 'change',
  resetClubKey: 'change',
  requestMapPack: 'change',
  grantCompPlan: 'change',
} as const satisfies Record<keyof ClubApiClient, 'kept' | 'read' | 'change'>;

const kindOf = (key: string) =>
  (CALLS as Record<string, 'kept' | 'read' | 'change' | undefined>)[key];

/** An answer kept: the request (shared while it is under way), and when it answered. */
interface Kept {
  answer: Promise<unknown>;
  at?: number;
}

/** Every keeping client's `forget`, so a page's reload drops what any of them kept. */
const keepers = new Set<() => void>();

/** Drops every answer kept: the next load of every page asks the club service again. */
export function forgetClubReads(): void {
  for (const forget of keepers) forget();
}

/**
 * `client`, keeping its `kept` reads' answers for CLUB_READS_KEPT_MS: the same call with the
 * same arguments while one is under way or kept is answered from it. A refusal is never kept.
 * `forget` drops everything kept (a club switch, sign-out).
 */
export function keepingReads(
  client: ClubApiClient,
  now: () => number = Date.now,
): { client: ClubApiClient; forget: () => void } {
  const kept = new Map<string, Kept>();
  const forget = () => kept.clear();
  keepers.add(forget);
  const read = (key: string, call: () => Promise<unknown>) => {
    const entry = kept.get(key);
    if (entry && (entry.at === undefined || now() - entry.at < CLUB_READS_KEPT_MS))
      return entry.answer;
    const fresh: Kept = { answer: call() };
    kept.set(key, fresh);
    fresh.answer.then(
      () => (fresh.at = now()),
      () => kept.get(key) === fresh && kept.delete(key),
    );
    return fresh.answer;
  };
  const keeping = new Proxy(client, {
    get(target, key, receiver) {
      const value: unknown = Reflect.get(target, key, receiver);
      if (typeof value !== 'function' || typeof key !== 'string') return value;
      const call = (args: unknown[]) => Reflect.apply(value, target, args) as Promise<unknown>;
      switch (kindOf(key)) {
        case 'kept':
          return (...args: unknown[]) => read(`${key}:${JSON.stringify(args)}`, () => call(args));
        case 'change':
          return (...args: unknown[]) => call(args).finally(forget);
        default:
          return (...args: unknown[]) => call(args);
      }
    },
  });
  return { client: keeping, forget };
}
