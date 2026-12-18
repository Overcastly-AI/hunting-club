// Plane geometry of drawn shapes (propertyLine.ts): a ring's corners, crossing edges, which side
// of a ring a point is on, and whether two shapes overlap or one is within another.

import { midpoint, pointsBounds, type Ring } from '../tiles/maps';

/** A ring's corners: no closing repeat and no corner twice in a row. */
export function ringCorners(ring: Ring): Ring {
  const corners: Ring = [];
  for (const [lon, lat] of ring) {
    const last = corners[corners.length - 1];
    if (!last || last[0] !== lon || last[1] !== lat) corners.push([lon, lat]);
  }
  const first = corners[0];
  const last = corners[corners.length - 1];
  if (corners.length > 1 && first![0] === last![0] && first![1] === last![1]) corners.pop();
  return corners;
}

type Point = readonly [number, number];

const cross = (o: Point, a: Point, b: Point) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

const within = (p: Point, a: Point, b: Point) =>
  Math.min(a[0], b[0]) <= p[0] &&
  p[0] <= Math.max(a[0], b[0]) &&
  Math.min(a[1], b[1]) <= p[1] &&
  p[1] <= Math.max(a[1], b[1]);

/**
 * Whether segments ab and cd touch (crossing, or one end on the other, or overlapping). With
 * `proper`, only a proper crossing counts: each passes through the other's inside, so two
 * shapes meeting along a side or at a corner do not.
 */
function segmentsTouch(a: Point, b: Point, c: Point, d: Point, proper = false): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0)))
    return true;
  if (proper) return false;
  return (
    (d1 === 0 && within(a, c, d)) ||
    (d2 === 0 && within(b, c, d)) ||
    (d3 === 0 && within(c, a, b)) ||
    (d4 === 0 && within(d, a, b))
  );
}

/** Whether any two sides of a ring of corners cross or touch, other than neighbours at their corner. */
export function ringCrossesItself(corners: Ring): boolean {
  const n = corners.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      // Neighbouring sides share a corner; that touch is the ring itself.
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      const a = corners[i]!;
      const b = corners[(i + 1) % n]!;
      const c = corners[j]!;
      const d = corners[(j + 1) % n]!;
      if (segmentsTouch(a, b, c, d)) return true;
    }
  }
  // Neighbours folding back onto each other (a spike) overlap along a side.
  return corners.some((corner, i) => {
    const prev = corners[(i + n - 1) % n]!;
    const next = corners[(i + 1) % n]!;
    return cross(prev, corner, next) === 0 && within(next, prev, corner);
  });
}

/** The outer ring of each polygon in a GeoJSON Polygon or MultiPolygon, as corners. */
export function outerRings(polygon: { type: string; coordinates: unknown }): Ring[] {
  const isPosition = (v: unknown): v is [number, number] =>
    Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number';
  const ring = (v: unknown): Ring =>
    Array.isArray(v) ? ringCorners(v.filter(isPosition).map(([lon, lat]) => [lon, lat])) : [];
  const coordinates = Array.isArray(polygon.coordinates) ? polygon.coordinates : [];
  return polygon.type === 'MultiPolygon'
    ? coordinates.map((p: unknown) => ring(Array.isArray(p) ? p[0] : undefined))
    : [ring(coordinates[0])];
}

export type Shape = { type: string; coordinates: unknown };

/**
 * Coordinates are compared at the mesh's own resolution, 1e-7 degree (a pin's sfixed32 on the
 * wire), so a shape the club API accepted never reads differently on a phone.
 */
export const COORDINATE_STEPS_PER_DEGREE = 1e7;

/** Where a point lies against a ring of corners: inside, on one of its sides, or outside. */
export type RingSide = 'inside' | 'on' | 'outside';

/** Ray casting; a point on a side (or a corner) is `on`. */
function sideOfRing(p: Point, ring: readonly Point[]): RingSide {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j]!;
    const b = ring[i]!;
    if (cross(a, b, p) === 0 && within(p, a, b)) return 'on';
    if (a[1] > p[1] !== b[1] > p[1]) {
      const x = a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
      if (p[0] < x) inside = !inside;
    }
  }
  return inside ? 'inside' : 'outside';
}

/**
 * Where a point ([lon, lat]) lies against a shape: inside one of its outer rings, on one's line
 * (a side or a corner), or outside them all. Compared at 1e-7 degree, as the other shape rules.
 */
export function pointOnShape(point: readonly [number, number], shape: Shape): RingSide {
  const rings = outerRings(shape);
  const box = pointsBounds([...rings.flat(), point]);
  if (!box) return 'outside';
  const step = (v: number, from: number) => Math.round((v - from) * COORDINATE_STEPS_PER_DEGREE);
  const at: Point = [step(point[0], box[0]), step(point[1], box[1])];
  let found: RingSide = 'outside';
  for (const ring of rings) {
    const side = sideOfRing(
      at,
      ringCorners(ring.map(([lon, lat]) => [step(lon, box[0]), step(lat, box[1])])),
    );
    if (side === 'inside') return side;
    if (side === 'on') found = side;
  }
  return found;
}

/**
 * Two shapes' outer rings in whole 1e-7 degree steps from the corner of their shared box, so
 * every product stays exact; null when their boxes are apart (they cannot meet).
 */
function onGrid(a: Shape, b: Shape): { a: Point[][]; b: Point[][] } | null {
  const ra = outerRings(a);
  const rb = outerRings(b);
  const box = (rings: Ring[]) => pointsBounds(rings.flat());
  const [boxA, boxB] = [box(ra), box(rb)];
  if (!boxA || !boxB) return null;
  if (boxA[0] > boxB[2] || boxB[0] > boxA[2] || boxA[1] > boxB[3] || boxB[1] > boxA[3]) return null;
  const west = Math.min(boxA[0], boxB[0]);
  const south = Math.min(boxA[1], boxB[1]);
  const step = (v: number, from: number) => Math.round((v - from) * COORDINATE_STEPS_PER_DEGREE);
  const grid = (rings: Ring[]) =>
    rings.map((r) => ringCorners(r.map(([lon, lat]) => [step(lon, west), step(lat, south)])));
  return { a: grid(ra), b: grid(rb) };
}

const sides = (ring: readonly Point[]) =>
  ring.map((p, i) => [p, ring[(i + 1) % ring.length]!] as const);

/** The same corners (any start, either way round). */
function sameRing(a: readonly Point[], b: readonly Point[]): boolean {
  const key = (p: Point) => `${p[0]},${p[1]}`;
  const corners = new Set(b.map(key));
  return a.length === b.length && a.every((p) => corners.has(key(p)));
}

/** Rings that share ground: a side properly crossing, a corner or side's middle strictly inside, or the same ring. */
function ringsOverlap(a: readonly Point[], b: readonly Point[]): boolean {
  if (sameRing(a, b)) return true;
  for (const [p, q] of sides(a)) {
    for (const [r, s] of sides(b)) if (segmentsTouch(p, q, r, s, true)) return true;
  }
  const strictlyIn = (ring: readonly Point[], other: readonly Point[]) =>
    ring.some((p) => sideOfRing(p, other) === 'inside') ||
    sides(ring).some((side) => sideOfRing(midpoint(side), other) === 'inside');
  return strictlyIn(a, b) || strictlyIn(b, a);
}

/**
 * Whether two drawn shapes share ground (inside each other at all). Touching sides and shared
 * corners are not sharing: neighbouring pieces of ground may meet. Compared at 1e-7 degree.
 */
export function shapesOverlap(a: Shape, b: Shape): boolean {
  const grid = onGrid(a, b);
  return !!grid && grid.a.some((ra) => grid.b.some((rb) => ringsOverlap(ra, rb)));
}

/**
 * Whether `inner` lies wholly inside `outer` (on its line counts as inside): every corner and
 * the middle of every side inside or on it, and no side properly crossing its line.
 */
export function shapeWithin(inner: Shape, outer: Shape): boolean {
  const grid = onGrid(inner, outer);
  if (!grid) return false;
  const inRing = (ring: readonly Point[]) =>
    grid.b.some(
      (o) =>
        ring.every((p) => sideOfRing(p, o) !== 'outside') &&
        sides(ring).every((side) => sideOfRing(midpoint(side), o) !== 'outside') &&
        !sides(ring).some(([p, q]) => sides(o).some(([r, s]) => segmentsTouch(p, q, r, s, true))),
    );
  return grid.a.every(inRing);
}
