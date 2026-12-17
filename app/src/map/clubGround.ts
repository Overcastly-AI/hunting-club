// The club's ground on a map, the one rule for the Map tab and the clubhouse board: which of the
// club's map packs a basemap draws from and the box a map opens fitted to. Its stands as map
// markers are openStandOnMap (checkin/placement, free of React Native for the screenshot driver).
// Works offline: everything comes from what the last club sync saved here.
import type { LatLon } from '@huntclub/mesh';
import { BASEMAPS, clubGroundBounds, pointsBounds, zoneOccupiedLabel } from '@huntclub/shared';

import { byZone } from '../checkin/occupancy';
import type { LocalClubMapPack } from '../club/mapPacks';
import { spacing } from '../theme';
import { baseOf, type BasemapLayerId } from './basemaps';
import { boundsAround } from './geo';
import type { Bounds } from './tiles';
import type { ZoneOnlyHunter } from './types';

/** Ground kept around the property when a map fits it, inside the open map (openMapInsets). */
export const PROPERTY_FIT_PAD = spacing.xl;

/** The club's map packs for `basemap`'s tiles saved here (one per property; drawn offline). */
export const clubPacksFor = (
  packs: readonly LocalClubMapPack[],
  basemap: BasemapLayerId,
): LocalClubMapPack[] => packs.filter((pack) => pack.source === BASEMAPS[baseOf(basemap)].source);

/**
 * The club's map packs a map draws on `basemap` (its style's `ClubPackLayers`): `base`, the
 * basemap's own (`clubPacksFor`), and `extracts`, where the contours and public land come from
 * offline. An extract is cut to the property, not to the basemap its pack was built for, so a
 * Topo-only pack's extracts draw on Hybrid too. Each property's extract of a hosted archive is
 * read from one pack only (the basemap's own, else the newest that carries it), so no line is
 * drawn twice from two files.
 */
export function clubMapLayers(
  packs: readonly LocalClubMapPack[],
  basemap: BasemapLayerId,
): { base: LocalClubMapPack[]; extracts: LocalClubMapPack[] } {
  const base = clubPacksFor(packs, basemap);
  const others = packs
    .filter((pack) => !base.includes(pack))
    .sort((a, b) => b.builtAt.localeCompare(a.builtAt));
  const taken = new Set<string>();
  const extracts = [...base, ...others].flatMap((pack) => {
    const fresh = pack.extracts.filter((id) => {
      const key = JSON.stringify([pack.clubId, pack.propertyId, id]);
      if (taken.has(key)) return false;
      taken.add(key);
      return true;
    });
    return fresh.length > 0 ? [{ ...pack, extracts: fresh }] : [];
  });
  return { base, extracts };
}

/**
 * The club's ground as a box, as the web admin's club map opens on it (the shared
 * `clubGroundBounds`): its property lines (`properties`: all of them, or the one picked), else
 * its zones and stands (a lone stand with room around it, `boundsAround`), else its map packs'
 * box. Nothing for a free party (no line, zones, stands or pack).
 */
export function propertyBounds({
  properties,
  zones,
  packs,
  stands,
}: {
  properties?: readonly { boundary: { coordinates: unknown } }[] | undefined;
  zones?: readonly { boundary: { coordinates: unknown } }[] | undefined;
  packs?: readonly Pick<LocalClubMapPack, 'bounds'>[] | undefined;
  stands?: readonly { position: LatLon }[] | undefined;
}): Bounds | undefined {
  const lines = (properties ?? []).map((p) => p.boundary);
  const ground = clubGroundBounds({
    lines,
    zones: (zones ?? []).map((a) => a.boundary),
    points: (stands ?? []).map((s) => [s.position.lon, s.position.lat] as const),
  });
  // Stands alone (no line or area) may be one spot: framed with room around them.
  const standsOnly = lines.length === 0 && !zones?.length;
  if (ground) return standsOnly ? boundsAround(boundsCorners(ground)) : ground;
  // No ground drawn yet: the box around the packs' boxes.
  const corners = (packs ?? []).flatMap(({ bounds: [w, s, e, n] }) => [
    [w, s] as const,
    [e, n] as const,
  ]);
  return pointsBounds(corners) ?? undefined;
}

/**
 * The properties a map fits: the one picked (a tap on its name, Show on map), else all of them.
 */
export const fittedProperties = <P extends { id: string }>(
  properties: readonly P[],
  selectedId: string | null,
): readonly P[] => {
  const picked = properties.filter((p) => p.id === selectedId);
  return picked.length > 0 ? picked : properties;
};

/** A box's south-west and north-east corners, to frame it with other points (boundsAround). */
export const boundsCorners = ([west, south, east, north]: Bounds): LatLon[] => [
  { lon: west, lat: south },
  { lon: east, lat: north },
];

/**
 * Zones with hunters sharing zone only in them (Location privacy): their ids, for the stronger
 * wash, and the zones with those names said ("Zone 3 · occupied (Dale, Jim)"), for the labels.
 */
export function zoneOccupancy<Z extends { id: string; meshId?: number; name: string }>(
  zones: readonly Z[],
  hunters: readonly Pick<ZoneOnlyHunter, 'zoneId' | 'displayName'>[],
): { occupied: ReadonlySet<string>; zones: Z[] } {
  const names = byZone(hunters);
  const occupied = new Set<string>();
  const labelled = zones.map((zone) => {
    const inside = zone.meshId !== undefined ? names.get(zone.meshId) : undefined;
    if (!inside) return zone;
    occupied.add(zone.id);
    return {
      ...zone,
      name: zoneOccupiedLabel(
        zone.name,
        inside.map((h) => h.displayName),
      ),
    };
  });
  return { occupied, zones: labelled };
}
