import { areaOutline } from '@huntclub/design';
import { mercatorLonLat, mercatorXY, polygonRings } from '@huntclub/shared';

import { worldPoints } from './geo';

/** A dot on an area's edge, shown from map zoom `minZoom` (`areaDots`). */
export type AreaDot = GeoJSON.Feature<GeoJSON.Point, { minZoom: number }>;

/** How the dots are laid: `spacing` screen points apart at zoom `zooms.max` (`areaOutline`). */
type DotLayout = { spacing: number; zooms: { min: number; max: number } };

/**
 * The dots of club areas' outlines (`areaOutline`), for the app's circle layer: one every
 * `spacing` points along each ring of each boundary (outer rings, holes and the polygons of a
 * multipolygon alike) at zoom `zooms.max`, walked in Web Mercator, the map's own projection, so
 * they sit on the drawn edge. Each dot carries the zoom it shows from: every other dot drops out
 * per zoom level out, so on screen they stay `spacing` to twice that apart down to `zooms.min`,
 * below which the dots of `zooms.min` all show (minZoom 0). Each ring starts with a dot on its
 * first corner; a closed ring's start is not dotted twice.
 */
export function areaDots(
  boundaries: readonly { coordinates: unknown }[],
  { spacing, zooms }: DotLayout = { spacing: areaOutline.spacing, zooms: areaOutline.dotZooms },
): AreaDot[] {
  const world = worldPoints(zooms.max);
  const levels = zooms.max - zooms.min;
  /** The zoom the `index`th dot of a ring shows from: coarser the more times 2 divides it. */
  const minZoom = (index: number) => {
    let level = 0;
    while (level < levels && index % 2 ** (level + 1) === 0) level++;
    return level === levels ? 0 : zooms.max - level;
  };
  const dots: AreaDot[] = [];
  for (const boundary of boundaries) {
    for (const ring of polygonRings(boundary)) {
      const points = ring.map(([lon, lat]): [number, number] => {
        const [x, y] = mercatorXY(lon, lat);
        return [x * world, y * world];
      });
      const [first, last] = [points[0], points[points.length - 1]];
      if (!first || !last) continue;
      if (first[0] !== last[0] || first[1] !== last[1]) points.push(first);
      let index = 0;
      /** How far along the ring the edge starting at corner `i - 1` starts. */
      let at = 0;
      for (let i = 1; i < points.length; i++) {
        const [x0, y0] = points[i - 1]!;
        const [x1, y1] = points[i]!;
        const length = Math.hypot(x1 - x0, y1 - y0);
        // Dots up to, not on, the edge's end: the next edge (or, closing the ring, the first
        // dot) has it.
        for (let next = index * spacing; next < at + length; next = ++index * spacing) {
          const t = (next - at) / length;
          const [lon, lat] = mercatorLonLat(
            (x0 + t * (x1 - x0)) / world,
            (y0 + t * (y1 - y0)) / world,
          );
          dots.push({
            type: 'Feature',
            properties: { minZoom: minZoom(index) },
            geometry: { type: 'Point', coordinates: [lon, lat] },
          });
        }
        at += length;
      }
    }
  }
  return dots;
}
