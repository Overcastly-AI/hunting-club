// The shape rules for drawn polygons: one source for the club API (which refuses a bad property
// line in the club create and update requests, and a bad zone in the zone requests, club.ts) and
// the web admin's draw tool (which says why first). A stored shape is a GeoJSON Polygon or
// MultiPolygon, holes allowed, and each outer ring is read and checked; a shape sent to the club
// API is one outline (ONE_OUTLINE: the editors draw one ring). Every shape needs enough corners
// and sides that do not cross; a property line must also be big enough to be a property and
// small enough for a map pack.
import { z } from 'zod';
import { polygonSchema, shapeRingsAsSent, type Polygon } from './fields';
import { SHAPE_LIMITS } from './limits';
import { BASEMAP_IDS, estimateClubPack, midpoint, pointsBounds, type Ring } from './maps';

/** Square metres in an acre. */
const SQUARE_METRES_PER_ACRE = 4046.8564224;
/** Metres per degree of latitude (and of longitude at the equator). */
export const METRES_PER_DEGREE = 111_320;

export const PROPERTY_LINE_LIMITS = {
  /** Corners in one outer ring. */
  minPoints: 3,
  maxPoints: SHAPE_LIMITS.ringCorners,
  /** Smaller than this is a slip of the mouse, not a hunting property. */
  minAcres: 1,
} as const;

/** What any drawn shape can get wrong. */
export type ShapeProblem = 'tooFewPoints' | 'tooManyPoints' | 'crosses';

export type PropertyLineProblem = ShapeProblem | 'tooSmall' | 'tooBig';

/** What the draw tool says, and the club API's refusal message. */
export const PROPERTY_LINE_PROBLEMS: Record<PropertyLineProblem, string> = {
  tooFewPoints: `A property line needs at least ${PROPERTY_LINE_LIMITS.minPoints} corners.`,
  tooManyPoints: `A property line can have up to ${PROPERTY_LINE_LIMITS.maxPoints} corners.`,
  crosses: 'The line crosses itself. Move a corner so the sides do not cross.',
  tooSmall: `The property must be at least ${PROPERTY_LINE_LIMITS.minAcres} acre.`,
  tooBig: 'The property is too big for one map pack. Draw a smaller area.',
};

/** The shape rule's words for a drawn shape named `aShape` ("A zone"). */
const shapeProblemWords = (aShape: string): Record<ShapeProblem, string> => ({
  tooFewPoints: `${aShape} needs at least ${PROPERTY_LINE_LIMITS.minPoints} corners.`,
  tooManyPoints: `${aShape} can have up to ${PROPERTY_LINE_LIMITS.maxPoints} corners.`,
  crosses: PROPERTY_LINE_PROBLEMS.crosses,
});

/** What the draw tool says about a zone's shape, and the club API's refusal message. */
export const ZONE_SHAPE_PROBLEMS = shapeProblemWords('A zone');

/** What the draw tool says about an area shared in a direct message (never a club zone). */
export const SHARED_AREA_PROBLEMS = shapeProblemWords('An area');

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

/** A closed GeoJSON Polygon of one ring of corners (the first corner repeated last). */
export function propertyLinePolygon(corners: Ring): Polygon {
  return { type: 'Polygon', coordinates: [[...corners, corners[0]!]] };
}

/** The zone inside a ring of corners, in acres (flat Earth: true to well under 1% at club size). */
export function ringAcres(corners: Ring): number {
  if (corners.length < 3) return 0;
  const lat0 = corners.reduce((sum, [, lat]) => sum + lat, 0) / corners.length;
  const kx = METRES_PER_DEGREE * Math.cos((lat0 * Math.PI) / 180);
  let twice = 0;
  corners.forEach(([lon, lat], i) => {
    const [nextLon, nextLat] = corners[(i + 1) % corners.length]!;
    twice += lon * kx * (nextLat * METRES_PER_DEGREE) - nextLon * kx * (lat * METRES_PER_DEGREE);
  });
  return Math.abs(twice) / 2 / SQUARE_METRES_PER_ACRE;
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
function outerRings(polygon: { type: string; coordinates: unknown }): Ring[] {
  const isPosition = (v: unknown): v is [number, number] =>
    Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number';
  const ring = (v: unknown): Ring =>
    Array.isArray(v) ? ringCorners(v.filter(isPosition).map(([lon, lat]) => [lon, lat])) : [];
  const coordinates = Array.isArray(polygon.coordinates) ? polygon.coordinates : [];
  return polygon.type === 'MultiPolygon'
    ? coordinates.map((p: unknown) => ring(Array.isArray(p) ? p[0] : undefined))
    : [ring(coordinates[0])];
}

type Shape = { type: string; coordinates: unknown };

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

/**
 * A zone's size as people read it: "640 acres", "1 acre" (whole acres, US grouping). The one
 * wording for a club's acreage, a zone's row and a drawn shape's size, in the app and the web.
 */
export function formatAcres(acres: number): string {
  const whole = Math.round(acres);
  return `${whole.toLocaleString('en-US')} ${whole === 1 ? 'acre' : 'acres'}`;
}

/** The acres inside a property line or an area (every outer ring of a Polygon or MultiPolygon). */
export function shapeAcres(polygon: Shape): number {
  return outerRings(polygon).reduce((sum, r) => sum + ringAcres(r), 0);
}

/** Why a drawn shape is refused (corners, crossing sides), or null when it is a good one. */
export function shapeProblem(polygon: Shape): ShapeProblem | null {
  const rings = outerRings(polygon);
  if (rings.length === 0 || rings.some((r) => r.length < PROPERTY_LINE_LIMITS.minPoints))
    return 'tooFewPoints';
  if (rings.some((r) => r.length > PROPERTY_LINE_LIMITS.maxPoints)) return 'tooManyPoints';
  if (rings.some(ringCrossesItself)) return 'crosses';
  return null;
}

/** Why a property line is refused, or null when it is a good one. */
export function propertyLineProblem(polygon: Shape): PropertyLineProblem | null {
  const shape = shapeProblem(polygon);
  if (shape) return shape;
  if (shapeAcres(polygon) < PROPERTY_LINE_LIMITS.minAcres) return 'tooSmall';
  // Every basemap's map pack must be buildable: the same size rule the map-pack request uses.
  if (BASEMAP_IDS.some((basemap) => estimateClubPack(polygon, { basemap }).overLimit))
    return 'tooBig';
  return null;
}

/** Why a zone is refused, or null when it is a good one (the shape rule alone). */
export const zoneShapeProblem = (polygon: Shape): ShapeProblem | null => shapeProblem(polygon);

/**
 * The club API takes one outline per shape: no holes and no second part. No editor draws either
 * (drawnPolygon is one ring), and neither has a rule of its own (a hole crossing itself or lying
 * outside its ring, parts sharing ground and counting acres twice), so both are refused on the
 * way in. Shapes stored before are read as they are, and the acreage helpers still read them.
 */
export const ONE_OUTLINE = {
  problem: 'Draw one outline with no holes or separate parts.',
  /** Whether a shape is at most one ring in all (none is the corner rule's to refuse). */
  holds: (polygon: Polygon) => shapeRingsAsSent(polygon).length <= 1,
} as const;

/**
 * A schema for a drawn shape sent to the club API: one outline (ONE_OUTLINE), and not what
 * `problem` refuses, in `words`. The words never repeat what was sent.
 */
const shapeSchema = <P extends string>(
  problem: (polygon: Shape) => P | null,
  words: Record<P, string>,
) =>
  polygonSchema.superRefine((polygon, ctx) => {
    if (!ONE_OUTLINE.holds(polygon)) {
      ctx.addIssue({ code: 'custom', message: ONE_OUTLINE.problem });
      return;
    }
    const found = problem(polygon);
    if (found) ctx.addIssue({ code: 'custom', message: words[found] });
  });

/** A property line the club API accepts (club create and update requests). */
export const propertyLineSchema = shapeSchema(propertyLineProblem, PROPERTY_LINE_PROBLEMS);

/** A zone the club API accepts (zone create and update requests). */
export const zoneShapeSchema = shapeSchema(zoneShapeProblem, ZONE_SHAPE_PROBLEMS);
