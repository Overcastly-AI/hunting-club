import { invalidateQueries, QUERIES, type QueryName } from '../components/queryCache';
import type { ClubApi } from './types';

const {
  club,
  shell,
  myClubs,
  clubDetails,
  members,
  invites,
  settingsDetails,
  places,
  mapPacks,
  billing,
  compPlans,
  harvests,
} = QUERIES;

/** What the club and its name show in: the page, the shell's switcher and breadcrumb, My club. */
const CLUB_NAME = [club, shell, myClubs, clubDetails] as const;

/**
 * Each change the admin makes, and the cached queries it touches: the one table of which pages
 * load again after a change (invalidateQueries). A change not here touches no cached query.
 */
export const MUTATION_TOUCHES = {
  createClub: CLUB_NAME,
  // The club's time zone sets the Harvests page's days (loadClubHarvests).
  updateClub: [...CLUB_NAME, harvests],
  leaveClub: CLUB_NAME,
  deleteClub: CLUB_NAME,
  // The property line sets the club's acres and what a map pack covers.
  createProperty: [club, clubDetails, places, mapPacks],
  updateProperty: [club, clubDetails, places, mapPacks],
  deleteProperty: [club, clubDetails, places, mapPacks],
  // Your own name and role also show in the account menu (the shell) and the club list.
  updateMyProfile: [members, settingsDetails, clubDetails, shell, myClubs],
  updateMemberProfile: [members, settingsDetails, clubDetails, shell],
  setMemberAccess: [members, settingsDetails, clubDetails, shell, myClubs],
  removeMember: [members, settingsDetails, clubDetails],
  createInvite: [invites, clubDetails],
  revokeInvite: [invites, clubDetails],
  createStand: [places, clubDetails],
  updateStand: [places, clubDetails],
  deleteStand: [places, clubDetails],
  createZone: [places, clubDetails],
  updateZone: [places, clubDetails],
  deleteZone: [places, clubDetails],
  requestMapPack: [mapPacks, clubDetails],
  // The operator may grant their own club: every page that shows its plan loads again.
  grantCompPlan: [compPlans, billing, settingsDetails, shell, clubDetails, mapPacks],
} as const satisfies Partial<Record<keyof ClubApi, readonly QueryName[]>>;

type Touching = keyof typeof MUTATION_TOUCHES;
const touches = (key: PropertyKey): key is Touching => Object.hasOwn(MUTATION_TOUCHES, key);

const WRAPPED = Symbol('invalidating');

/**
 * `api` whose changes, once they go through, invalidate the queries they touch
 * (MUTATION_TOUCHES), so every page and the shell showing them load again: one place for it,
 * never a page reloading another's data by hand. A failed change invalidates nothing. Wrapping
 * twice is wrapping once.
 */
export function invalidating(api: ClubApi): ClubApi {
  if (WRAPPED in api) return api;
  const calls = new Map<PropertyKey, unknown>();
  return new Proxy(api, {
    has: (target, key) => key === WRAPPED || Reflect.has(target, key),
    get(target, key) {
      const value: unknown = Reflect.get(target, key);
      if (typeof value !== 'function') return value;
      if (!calls.has(key)) {
        const call = (...args: unknown[]): unknown => Reflect.apply(value, target, args);
        calls.set(
          key,
          touches(key)
            ? async (...args: unknown[]) => {
                const result: unknown = await call(...args);
                invalidateQueries(MUTATION_TOUCHES[key]);
                return result;
              }
            : call,
        );
      }
      return calls.get(key);
    },
  });
}
