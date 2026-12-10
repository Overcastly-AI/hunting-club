// Stands and zones' shape: who is signed in (an admin's Add stand and Draw zone) and how many
// stands and zones the club has (each table's rows, or its empty state at none), which set where
// the page's cards land (UI review 2026-12-09, round 4: a member's page, or a club of more or fewer
// stands than the placeholder's rows, moved the Zones card). The page keeps its club's shape on
// this device (clubShape.ts) and its placeholder draws it (placesCards.tsx's PlacesListShape, in
// the app and in index.html's first paint, whose script reads it: firstPaintBuild.tsx). Only the
// role and the two counts are kept. A club this device has not seen draws the first-visit shape
// (an admin's, PLACES_SHAPE_ROWS rows each): its cards may move once, on that first load only.
import {
  fieldOf,
  rememberClubShape,
  rememberedClubShape,
  shapePartShown,
  type ShapePartWhen,
} from './clubShape';

export interface PlacesShapeState {
  /** An admin's page: Add stand, Draw zone, and Add stand in the Stands empty state. */
  admin: boolean;
  stands: number;
  zones: number;
}

/** Rows in each table of a club this device has not seen. */
export const PLACES_SHAPE_ROWS = 3;
/**
 * A club this device has not seen: an admin's page, PLACES_SHAPE_ROWS of each. The role is known
 * before anything loads: the admin opens only a club the signed-in person administers (GET
 * /me/clubs, adminApi's chooseClub), so a member's page shows only when the club's member list
 * has since said otherwise, and that is kept for the next load.
 */
export const PLACES_FIRST_VISIT: PlacesShapeState = {
  admin: true,
  stands: PLACES_SHAPE_ROWS,
  zones: PLACES_SHAPE_ROWS,
};
/**
 * The most rows of each table index.html's first paint draws (its markup is fixed: a club of
 * more stands draws this many there, below the fold at every width, and all of them in the app).
 */
export const PLACES_FIRST_PAINT_ROWS = 12;

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** A kept shape, as stored (clubShape.ts); null (not known) when it is not one. */
export function parsePlacesShape(value: unknown): PlacesShapeState | null {
  const admin = fieldOf(value, 'admin');
  const stands = fieldOf(value, 'stands');
  const zones = fieldOf(value, 'zones');
  if (typeof admin !== 'boolean' || !isCount(stands) || !isCount(zones)) return null;
  return { admin, stands, zones };
}

/** The shape this device last saw for the club it opened last; null when it has seen none. */
export const rememberedPlacesShape = () => rememberedClubShape('places', parsePlacesShape);

/** Keeps `clubId`'s shape for its next cold load. */
export const rememberPlacesShape = (clubId: string, shape: PlacesShapeState) =>
  rememberClubShape('places', clubId, { ...shape });

/** The parts' axes of a shape: the role, and whether each table has rows. */
export interface PlacesPartAxes {
  role: 'admin' | 'member';
  stands: 'none' | 'some';
  zones: 'none' | 'some';
}

export const placesPartAxes = (shape: PlacesShapeState): PlacesPartAxes => ({
  role: shape.admin ? 'admin' : 'member',
  stands: shape.stands ? 'some' : 'none',
  zones: shape.zones ? 'some' : 'none',
});

/**
 * Each part of the placeholder that a shape may leave out, and the shapes that draw it: an
 * admin's Add stand and Draw zone, the Stands filter and table, the Stands empty state (with an
 * admin's Add stand, or without), the Zones table and its empty state. Each table's rows are its
 * count (placesCards.tsx; in the first paint, its stylesheet hides the rows past it).
 */
export const PLACES_SHAPE_PARTS = {
  'add-stand': { role: ['admin'] },
  'stands-filter': { stands: ['some'] },
  'stands-table': { stands: ['some'] },
  'stands-empty-admin': { stands: ['none'], role: ['admin'] },
  'stands-empty-member': { stands: ['none'], role: ['member'] },
  'draw-zone': { role: ['admin'] },
  'zones-table': { zones: ['some'] },
  'zones-empty': { zones: ['none'] },
} as const satisfies Record<
  string,
  Partial<{ [A in keyof PlacesPartAxes]: readonly PlacesPartAxes[A][] }>
>;
export type PlacesShapePart = keyof typeof PLACES_SHAPE_PARTS;

/** Whether `shape` draws `part`. */
export const placesPartShown = (part: PlacesShapePart, shape: PlacesShapeState) =>
  shapePartShown(PLACES_SHAPE_PARTS[part] as ShapePartWhen, { ...placesPartAxes(shape) });

/**
 * On <html>, from the first-paint script: the kept shape's role and whether each table has rows
 * (the first visit's when none is kept), and each table's rows (`standRows`, `zoneRows`). On
 * each first-paint part: its name.
 */
export const PLACES_SHAPE_ATTRIBUTES = {
  role: 'data-places-role',
  stands: 'data-places-stands',
  zones: 'data-places-zones',
} as const satisfies Record<keyof PlacesPartAxes, string>;
export const PLACES_ROWS_ATTRIBUTES = {
  stands: 'data-places-stand-rows',
  zones: 'data-places-zone-rows',
} as const;
export const PLACES_PART_ATTRIBUTE = 'data-places-part';
