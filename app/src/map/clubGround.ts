// The club's ground on a map, the one rule for the Map tab and the clubhouse board: which of the
// club's map packs a basemap draws from and the box a map opens fitted to. Its stands as map
// markers are openStandOnMap (checkin/placement, free of React Native for the screenshot driver).
// Works offline: everything comes from what the last club sync saved here.
import type { LatLon } from '@huntclub/mesh';
import { BASEMAPS, clubGroundBounds, type Polygon } from '@huntclub/shared';

import type { LocalClubMapPack } from '../club/mapPacks';
import { spacing } from '../theme';
import { baseOf, type BasemapLayerId } from './basemaps';
import { boundsAround } from './geo';
import type { Bounds } from './tiles';

/** Ground kept around the property when a map fits it, inside the open map (openMapInsets). */
export const PROPERTY_FIT_PAD = spacing.xl;

/** The club's map pack for `basemap`'s tiles, when one is saved here (drawn offline). */
export const clubPackFor = (
  packs: readonly LocalClubMapPack[],
  basemap: BasemapLayerId,
): LocalClubMapPack | undefined =>
  packs.find((pack) => pack.source === BASEMAPS[baseOf(basemap)].source);

/**
 * The club's ground as a box, as the web admin's club map opens on it (the shared
 * `clubGroundBounds`): its property line, else its areas and stands (a lone stand with room
 * around it, `boundsAround`), else its map pack's box. Nothing for a free party (no line, areas,
 * stands or pack).
 */
export function propertyBounds({
  boundary,
  areas,
  pack,
  stands,
}: {
  boundary?: Polygon | null | undefined;
  areas?: readonly { boundary: { coordinates: unknown } }[] | undefined;
  pack?: Pick<LocalClubMapPack, 'bounds'> | undefined;
  stands?: readonly { position: LatLon }[] | undefined;
}): Bounds | undefined {
  const ground = clubGroundBounds({
    boundary,
    areas: (areas ?? []).map((a) => a.boundary),
    points: (stands ?? []).map((s) => [s.position.lon, s.position.lat] as const),
  });
  // Stands alone (no line or area) may be one spot: framed with room around them.
  const standsOnly = !boundary && !areas?.length;
  return ground ? (standsOnly ? boundsAround(boundsCorners(ground)) : ground) : pack?.bounds;
}

/** A box's south-west and north-east corners, to frame it with other points (boundsAround). */
export const boundsCorners = ([west, south, east, north]: Bounds): LatLon[] => [
  { lon: west, lat: south },
  { lon: east, lat: north },
];
