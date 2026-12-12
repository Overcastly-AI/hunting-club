import {
  formatAcres,
  pluralize,
  type Club,
  type Harvest,
  type Invite,
  type MapPack,
  type Member,
  type Property,
  type Stand,
  type Subscription,
  type Zone,
} from '@huntclub/shared';
import type { ClubApi } from '../api/types';
import { QUERIES } from '../components/queryCache';
import { useAsync } from '../components/useAsync';

/** Everything My club reads about the club; a list that failed to load is undefined. */
export interface ClubDetails {
  members?: readonly Member[];
  stands?: readonly Stand[];
  zones?: readonly Zone[];
  /** The club's properties (each with its line, acreage and map pack). */
  properties?: readonly Property[];
  subscription?: Subscription | null;
  invites?: readonly Invite[];
  mapPacks?: readonly MapPack[];
  /** For a stand's recent harvests (StandDrawer). */
  harvests?: readonly Harvest[];
}

/** A stand, zone or property the club API saved, in the places as shown (replaced, or added). */
export const savedPlace =
  <K extends 'stands' | 'zones' | 'properties'>(
    kind: K,
    place: NonNullable<ClubDetails[K]>[number],
  ) =>
  (details: ClubDetails): ClubDetails => {
    const list = details[kind] as readonly { id: string }[] | undefined;
    if (!list) return details;
    const kept = list.some((p) => p.id === place.id);
    return {
      ...details,
      [kind]: kept ? list.map((p) => (p.id === place.id ? place : p)) : [...list, place],
    };
  };

/**
 * A stand, zone or property the club API deleted, gone from the places as shown (a stand's zone
 * is where it stands, so a deleted zone's stands are in no zone at once), and a deleted
 * property's map packs are gone with it.
 */
export const deletedPlace =
  (kind: 'stands' | 'zones' | 'properties', id: string) =>
  (details: ClubDetails): ClubDetails => ({
    ...details,
    properties:
      kind === 'properties' ? details.properties?.filter((p) => p.id !== id) : details.properties,
    mapPacks:
      kind === 'properties'
        ? details.mapPacks?.filter((m) => m.propertyId !== id)
        : details.mapPacks,
    stands: kind === 'stands' ? details.stands?.filter((s) => s.id !== id) : details.stands,
    zones: kind === 'zones' ? details.zones?.filter((a) => a.id !== id) : details.zones,
  });

/** One failed list must not blank the page: it reads as "not loaded" (undefined). */
const settle = <T>(load: Promise<T>) => load.catch(() => undefined);

export function useClubDetails(api: ClubApi) {
  return useAsync(
    async (): Promise<ClubDetails> => {
      const [members, stands, zones, properties, subscription, invites, mapPacks, harvests] =
        await Promise.all([
          settle(api.listMembers()),
          settle(api.listStands()),
          settle(api.listZones()),
          settle(api.listProperties()),
          settle(api.getSubscription()),
          settle(api.listInvites()),
          settle(api.listMapPacks()),
          settle(api.listHarvests()),
        ]);
      return { members, stands, zones, properties, subscription, invites, mapPacks, harvests };
    },
    [api],
    // A failed reload keeps the last good stands, zones and roster on the map (a 500 never wipes it).
    {
      keepLastOn: () => true,
      cache: QUERIES.clubDetails,
      what: "the club's stands, zones and members",
    },
  );
}

/** "412 acres, 3 stands, 2 zones": what the club holds, from what loaded. */
export function clubFacts(club: Club, details: ClubDetails): string {
  return [
    club.acreage === undefined ? null : formatAcres(club.acreage),
    details.stands ? pluralize(details.stands.length, 'stand') : null,
    details.zones ? pluralize(details.zones.length, 'zone') : null,
  ]
    .filter(Boolean)
    .join(', ');
}
