import { overdueAt } from '@huntclub/core';
import { clubWithProperties, SUN, sunReadout, type Club } from '@huntclub/shared';
import { boundsCentre, planBounds } from '../map/plan';
import { clubFacts, type ClubDetails } from './clubDetails';

/**
 * The club's places as My club shows them (what loaded; its active properties only), where they
 * are on the map, and the day there: the sun times and when the overdue alert goes out.
 */
export function clubPlaces(clubAsLoaded: Club, loaded: ClubDetails, now: number) {
  const stands = loaded.stands ?? [];
  const zones = loaded.zones ?? [];
  const properties = loaded.properties?.filter((p) => p.active !== false) ?? [];
  // The club with its properties as shown (acreage and first line), so a property saved here
  // counts at once; as loaded until they load.
  const club = loaded.properties ? clubWithProperties(clubAsLoaded, properties) : clubAsLoaded;
  // The property lines; until the list loads, the club's first line (the club view carries it),
  // so the sun times and the overdue alert are for the property from the first paint.
  const lines = loaded.properties
    ? properties.map((p) => p.boundary)
    : club.boundary
      ? [club.boundary]
      : [];
  const bounds = planBounds({ lines, zones, stands });
  const place = bounds ? boundsCentre(bounds) : null;
  const sun = sunReadout(place, now);
  const overdue = place ? overdueAt(now, place, club.overdueGraceMinutes, SUN) : undefined;
  const facts = clubFacts(club, loaded);
  return { stands, zones, properties, club, bounds, place, sun, overdue, facts };
}

export type ClubPlaces = ReturnType<typeof clubPlaces>;
