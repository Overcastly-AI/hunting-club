// The shape rules for drawn polygons: one source for the club API (which refuses a bad property
// line in the club create and update requests, and a bad zone in the zone requests, club.ts) and
// the web admin's draw tool (which says why first). A stored shape is a GeoJSON Polygon or
// MultiPolygon, holes allowed, and each outer ring is read and checked; a shape sent to the club
// API is one outline (ONE_OUTLINE: the editors draw one ring). Every shape needs enough corners
// and sides that do not cross; a property line must also be big enough to be a property and
// small enough for a map pack.

import { polygonSchema, shapeRingsAsSent, type Polygon } from '../fields';
import { SHAPE_LIMITS } from '../limits';
import { BASEMAP_IDS, estimateClubPack, type Ring } from '../tiles/maps';

import { type Shape, outerRings, ringCrossesItself } from './shapeGeometry';

export {
  COORDINATE_STEPS_PER_DEGREE,
  pointOnShape,
  ringCorners,
  ringCrossesItself,
  type RingSide,
  shapesOverlap,
  shapeWithin,
} from './shapeGeometry';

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
