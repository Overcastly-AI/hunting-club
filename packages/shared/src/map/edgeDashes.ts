import {
  MAP_MAX_ZOOM,
  mapWorldSize,
  mercatorLonLat,
  mercatorXY,
  polygonRings,
} from '../tiles/maps';

/**
 * One dash of an outline's edge, as a GeoJSON LineString of [lon, lat] points: drawn while the
 * map's zoom is at least `minZoom` and under `maxZoom` (`edgeDashes`).
 */
export interface EdgeDash {
  type: 'Feature';
  properties: { minZoom: number; maxZoom: number };
  geometry: { type: 'LineString'; coordinates: [lon: number, lat: number][] };
}

/** How the dashes are laid: `dash` screen px on, `gap` px off, laid afresh at each whole zoom. */
export interface DashLayout {
  dash: number;
  gap: number;
  /** The whole zooms dashes are laid at; below `min` its dashes show, above `max` its dashes. */
  zooms: { min: number; max: number };
}

/**
 * The dashes of polygons' outlines as geometry, for a map that cannot draw a dashed line itself
 * (Android's software GL draws no `line-dasharray` and no symbol icons, but plain lines; app
 * `ZonesLayer`). Every ring of every boundary (outer rings, holes, the polygons of a
 * multipolygon) is cut into `dash` px dashes `gap` px apart, walked in Web Mercator (the map's
 * own projection) so they sit on the drawn edge, once for each whole zoom from `zooms.min` to
 * `zooms.max`. The dashes laid at zoom z show from z up to z + 1, so on screen a dash is `dash` to
 * twice that long; those of `zooms.min` show at every zoom below it and those of `zooms.max` at
 * every zoom above. A dash runs round a corner it meets, so each ring starts with a dash at its
 * first corner, and its last dash stops at that corner rather than overlap the first.
 */
export function edgeDashes(
  boundaries: readonly { coordinates: unknown }[],
  { dash, gap, zooms }: DashLayout,
): EdgeDash[] {
  const period = dash + gap;
  const dashes: EdgeDash[] = [];
  for (const boundary of boundaries) {
    for (const ring of polygonRings(boundary)) {
      const world = ring.map(([lon, lat]) => mercatorXY(lon, lat));
      const [first, last] = [world[0], world[world.length - 1]];
      if (!first || !last) continue;
      if (first[0] !== last[0] || first[1] !== last[1]) world.push(first);
      for (let zoom = zooms.min; zoom <= zooms.max; zoom++) {
        const properties = {
          minZoom: zoom === zooms.min ? 0 : zoom,
          maxZoom: zoom === zooms.max ? MAP_MAX_ZOOM + 1 : zoom + 1,
        };
        const size = mapWorldSize(zoom);
        for (const coordinates of ringDashes(world, size, dash, period))
          dashes.push({
            type: 'Feature',
            properties,
            geometry: { type: 'LineString', coordinates },
          });
      }
    }
  }
  return dashes;
}

/** A closed ring's dashes (in world units, `size` px wide), as [lon, lat] lines. */
function ringDashes(
  world: readonly [number, number][],
  size: number,
  dash: number,
  period: number,
): [number, number][][] {
  const points = world.map(([x, y]): [number, number] => [x * size, y * size]);
  /** How far round the ring, in px, each corner is. */
  const along = [0];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]!;
    const [x1, y1] = points[i]!;
    along.push(along[i - 1]! + Math.hypot(x1 - x0, y1 - y0));
  }
  const length = along[along.length - 1]!;
  const lonLat = ([x, y]: [number, number]) => mercatorLonLat(x / size, y / size);
  /** The point `at` px round the ring, on the edge from corner `i - 1` to corner `i`. */
  const pointAt = (i: number, at: number): [number, number] => {
    const [x0, y0] = points[i - 1]!;
    const [x1, y1] = points[i]!;
    const span = along[i]! - along[i - 1]!;
    const t = span === 0 ? 0 : (at - along[i - 1]!) / span;
    return [x0 + t * (x1 - x0), y0 + t * (y1 - y0)];
  };
  const lines: [number, number][][] = [];
  let edge = 1;
  for (let start = 0; start < length; start += period) {
    const end = Math.min(start + dash, length);
    while (edge < points.length - 1 && along[edge]! <= start) edge++;
    const line = [pointAt(edge, start)];
    // The corners the dash runs round, then where it stops.
    let i = edge;
    while (i < points.length - 1 && along[i]! < end) line.push(points[i++]!);
    line.push(pointAt(i, end));
    lines.push(line.map(lonLat));
  }
  return lines;
}
