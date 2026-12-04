// The club's ground on a map, the one rule for the Map tab and the clubhouse board: which of the
// club's map packs a basemap draws from, the box a map opens fitted to, and the club's stands as
// map markers. Works offline: everything comes from what the last club sync saved here.
import type { LatLon } from '@huntclub/mesh';
import { BASEMAPS, polygonBounds, type Polygon } from '@huntclub/shared';

import type { ClubStand } from '../checkin/placement';
import type { LocalClubMapPack } from '../club/mapPacks';
import { spacing } from '../theme';
import { baseOf, type BasemapView } from './basemaps';
import { boundsAround } from './geo';
import type { Bounds } from './tiles';
import type { OpenStandOnMap } from './types';

/** Ground kept around the property when a map fits it, inside the open map (openMapInsets). */
export const PROPERTY_FIT_PAD = spacing.xl;

/** The club's map pack for `basemap`'s tiles, when one is saved here (drawn offline). */
export const clubPackFor = (
  packs: readonly LocalClubMapPack[],
  basemap: BasemapView,
): LocalClubMapPack | undefined =>
  packs.find((pack) => pack.source === BASEMAPS[baseOf(basemap)].source);

/**
 * The club's ground as a box: its property line, else its map pack's box, else around its
 * stands. Nothing for a free party (no line, pack or stands).
 */
export function propertyBounds({
  boundary,
  pack,
  stands,
}: {
  boundary?: Polygon | null | undefined;
  pack?: Pick<LocalClubMapPack, 'bounds'> | undefined;
  stands?: readonly { position: LatLon }[] | undefined;
}): Bounds | undefined {
  if (boundary) return polygonBounds(boundary);
  if (pack) return pack.bounds;
  return stands?.length ? boundsAround(stands.map((s) => s.position)) : undefined;
}

/** A box's south-west and north-east corners, to frame it with other points (boundsAround). */
export const boundsCorners = ([west, south, east, north]: Bounds): LatLon[] => [
  { lon: west, lat: south },
  { lon: east, lat: north },
];

/** A club stand nobody is in, as the map draws it (OpenStandMarker; a pin when its type is unknown). */
export const openStandOnMap = (stand: ClubStand): OpenStandOnMap => ({
  id: `stand-${stand.meshId}`,
  name: stand.name,
  ...(stand.type ? { type: stand.type } : {}),
  position: stand.position,
});
