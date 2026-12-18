// Polygon rings, label points and bounds (maps.ts), for a club's ground on the map.

import type { Bounds } from '../tiles/tileMath';

/** A ring of [lon, lat] points. */
export type Ring = [lon: number, lat: number][];

/**
 * Every ring of a GeoJSON Polygon or MultiPolygon (outer rings and holes), as [lon, lat]
 * points; anything that is not a position is skipped, so a malformed polygon gives fewer
 * rings, never a crash.
 */
export function polygonRings(polygon: { coordinates: unknown }): Ring[] {
  const rings: Ring[] = [];
  const isPosition = (value: unknown): value is [number, number] =>
    Array.isArray(value) && typeof value[0] === 'number' && typeof value[1] === 'number';
  const walk = (value: unknown) => {
    if (!Array.isArray(value)) return;
    if (value.length > 0 && value.every(isPosition)) {
      rings.push(value.map(([lon, lat]) => [lon, lat]));
    } else value.forEach(walk);
  };
  walk(polygon.coordinates);
  return rings;
}

/**
 * Where a polygon's name goes: the middle of its north edge (the map sets it just inside, by
 * `mapChrome.labels.zone.drop`), so stands, usually inside a zone, rarely sit on it.
 */
export function ringsLabelPoint(rings: readonly Ring[]): [lon: number, lat: number] | null {
  const points = rings[0];
  if (!points || points.length === 0) return null;
  const lons = points.map((p) => p[0]);
  const north = Math.max(...points.map((p) => p[1]));
  return [(Math.min(...lons) + Math.max(...lons)) / 2, north];
}

/** The point halfway between two points (two fingers on the map, or a side's two ends). */
export const midpoint = ([a, b]: readonly [readonly [number, number], readonly [number, number]]): [
  number,
  number,
] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Bounding box of [lon, lat] points (null with none). */
export function pointsBounds(points: readonly (readonly [number, number])[]): Bounds | null {
  if (points.length === 0) return null;
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

/** Bounding box of a GeoJSON Polygon or MultiPolygon (a club's property line). */
export function polygonBounds(polygon: { coordinates: unknown }): Bounds {
  const bounds = pointsBounds(polygonRings(polygon).flat());
  if (!bounds) throw new Error('polygon has no coordinates');
  return bounds;
}

/**
 * The club's ground a club map opens fitted to, and Fit property frames (the web admin's club
 * maps and the app's alike; UI Director, 2026-12-06): its property lines alone where it has any
 * (`lines`: every property's, or the one selected), so a stand or zone drawn far off never pulls
 * the map out to a whole region; else its zones and stands (`points`, [lon, lat]) together; null
 * with none of them.
 */
export function clubGroundBounds({
  lines = [],
  zones = [],
  points = [],
}: {
  lines?: readonly { coordinates: unknown }[];
  zones?: readonly { coordinates: unknown }[];
  points?: readonly (readonly [number, number])[];
}): Bounds | null {
  const line = pointsBounds(lines.flatMap((l) => polygonRings(l).flat()));
  return line ?? pointsBounds([...zones.flatMap((z) => polygonRings(z).flat()), ...points]);
}
