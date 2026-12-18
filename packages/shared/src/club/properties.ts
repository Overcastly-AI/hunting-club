// A club's properties (docs/SPEC.md "Properties, zones and location privacy"): the separate
// pieces of ground it hunts, each with its own name, line, acreage and map pack. The one rule
// for a property's line among the club's other properties and its zones, used by the club API
// (which refuses what breaks it, in these words) and by the web and app editors (which say why
// first), and the one rule for a property's and a club's acreage. Pure, so it runs everywhere.
import { textProblem } from '../fields';
import {
  DRAW_SUBJECTS,
  drawnPolygon,
  drawProblem,
  drawStillNeeded,
  type DrawState,
} from '../map/draw';
import { PLACE_NAME_MAX, PROPERTIES_PER_CLUB_MAX, PROPERTY_ACRES_MAX } from '../limits';
import {
  PropertyCreateSchema,
  PropertyUpdateSchema,
  type Club,
  type Property,
  type PropertyCreate,
  type PropertyUpdate,
} from './club';
import {
  formatAcres,
  propertyLineProblem,
  PROPERTY_LINE_PROBLEMS,
  shapeAcres,
  shapesOverlap,
  shapeWithin,
  type PropertyLineProblem,
} from '../map/propertyLine';

type Shape = { type: string; coordinates: unknown };

/** What a property's line can get wrong among the club's ground. */
export type PropertyProblem =
  | PropertyLineProblem
  /** It shares ground with another of the club's properties. */
  | 'overlapsProperty'
  /** A redrawn line leaves one of the property's zones (zones) outside it. */
  | 'leavesZoneOutside'
  /** The club already has as many properties as it may. */
  | 'tooMany';

/** A problem, with the name of the property or zone it is about (when it is about one). */
export type PropertyFinding = { problem: PropertyProblem; name?: string };

/** What the editors say and the club API's refusal message, for each problem. */
export const PROPERTY_PROBLEMS: Record<PropertyProblem, (name?: string) => string> = {
  ...(Object.fromEntries(
    Object.entries(PROPERTY_LINE_PROBLEMS).map(([problem, words]) => [problem, () => words]),
  ) as Record<PropertyLineProblem, () => string>),
  overlapsProperty: (name) =>
    `This line overlaps ${name ?? 'another property'}. A club's properties never share ground: move the line off it.`,
  leavesZoneOutside: (name) =>
    `The line leaves the ${DRAW_SUBJECTS.zone.noun} ${name ? `“${name}” ` : ''}outside the property. Draw the line around it, or change that ${DRAW_SUBJECTS.zone.noun} first.`,
  tooMany: () => `A club can have up to ${PROPERTIES_PER_CLUB_MAX} properties.`,
};

/** A finding in words. */
export const propertyProblemWords = (found: PropertyFinding) =>
  PROPERTY_PROBLEMS[found.problem](found.name);

type Named = { name: string; boundary: Shape };

/**
 * A property's fields as an editor saves them (what checkProperty passed): its name, its line and
 * its acreage the deeded one typed, or none for its line's.
 */
export type PropertyFields = Pick<PropertyCreate, 'name' | 'boundary'> & {
  acreage?: number | undefined;
};

/**
 * Why a property's line is refused among the club's ground, or null when it is a good one: the
 * property-line rule (corners, crossing sides, size, map-pack limit), then sharing ground with
 * another of the club's properties (`otherProperties`: the active ones, without this one), then
 * leaving one of its zones (`itsZones`) outside. Touching lines are allowed.
 */
export function propertyProblem(
  property: { boundary: Shape },
  otherProperties: readonly Named[],
  itsZones: readonly Named[],
): PropertyFinding | null {
  const line = propertyLineProblem(property.boundary);
  if (line) return { problem: line };
  const overlapped = otherProperties.find((other) =>
    shapesOverlap(property.boundary, other.boundary),
  );
  if (overlapped) return { problem: 'overlapsProperty', name: overlapped.name };
  const outside = itsZones.find((zone) => !shapeWithin(zone.boundary, property.boundary));
  if (outside) return { problem: 'leavesZoneOutside', name: outside.name };
  return null;
}

/** Whether a club with `count` properties may add another. */
export const canAddProperty = (count: number) => count < PROPERTIES_PER_CLUB_MAX;

/**
 * A club's ground in words, from the cap: "up to 20 properties, each divided into named zones". The public site and the Privacy copy say it.
 */
export const CLUB_GROUND = `up to ${PROPERTIES_PER_CLUB_MAX} properties, each divided into named zones`;

/** A property's acreage: the figure the admin typed (the deeded one), else its drawn line's. */
export const propertyAcres = (property: { boundary: Shape; acreage?: number | undefined }) =>
  property.acreage ?? shapeAcres(property.boundary);

/** A club's acreage: the sum of its active properties' (derived, never stored). */
export const clubAcres = (
  properties: readonly { boundary: Shape; acreage?: number | undefined; active?: boolean }[],
) => properties.reduce((sum, p) => (p.active === false ? sum : sum + propertyAcres(p)), 0);

/**
 * A property's name on the club's maps and lists (app and web): "Home Farm · 320 acres", so a
 * club with several properties can tell them apart at a glance.
 */
export const propertyLabel = (property: {
  name: string;
  boundary: Shape;
  acreage?: number | undefined;
}) => `${property.name} · ${formatAcres(propertyAcres(property))}`;

/**
 * A club as the club API sends it: its `acreage` the sum of its active properties' and its
 * `boundary` the first one's line (for apps from before properties), none with no property.
 * Properties come first first (by mesh id).
 */
export function clubWithProperties(
  club: Club,
  properties: readonly Pick<Property, 'boundary' | 'acreage' | 'active'>[],
): Club {
  const { acreage: _acres, boundary: _line, ...rest } = club;
  const active = properties.filter((p) => p.active !== false);
  if (active.length === 0) return rest;
  return { ...rest, acreage: clubAcres(active), boundary: active[0]!.boundary };
}

/** A property's name among the zones' on a map (placed by the same rule), under an id no zone has. */
const PROPERTY_LABEL = 'property:';
export const propertyLabelId = (propertyId: string) => `${PROPERTY_LABEL}${propertyId}`;

/** The property a map name is of (`propertyLabelId`), or null for a zone's. */
export const propertyOfLabelId = (labelId: string): string | null =>
  labelId.startsWith(PROPERTY_LABEL) ? labelId.slice(PROPERTY_LABEL.length) : null;

/**
 * The club's properties as names to place with the zones' on a map (the app's and the web's):
 * each line's name and acreage (`propertyLabel`), under its `propertyLabelId`.
 */
export const propertyNamePlaces = <B extends Shape>(
  properties: readonly { id: string; name: string; boundary: B; acreage?: number | undefined }[],
) =>
  properties.map((p) => ({
    id: propertyLabelId(p.id),
    name: propertyLabel(p),
    boundary: p.boundary,
  }));

/**
 * A property's name on a map, said aloud: a tap picks it (the map and Fit property fit it
 * alone), and a tap on the picked one shows them all again.
 */
export const PROPERTY_PICK = {
  pick: (name: string) => `Fit ${name}`,
  picked: (name: string) => `${name}, selected. Show all properties`,
} as const;

/** The property's name field. */
export const PROPERTY_NAME_LABEL = 'Property name';

/** What the editors say when the property has no usable name. */
export const PROPERTY_NAME_PROBLEM = `Enter the property name, up to ${PLACE_NAME_MAX} characters.`;

/** The deeded acreage field: blank keeps the drawn line's. */
export const PROPERTY_ACRES = {
  label: 'Deeded acres (optional)',
  hint: 'Leave blank to use the acres of the line you drew.',
  problem: `Enter the acres as a number up to ${PROPERTY_ACRES_MAX.toLocaleString('en-US')}, or leave it blank.`,
} as const;

/**
 * A typed acreage: undefined when blank, null when it is not a number of acres the club API takes
 * (the property schema's own acreage rule).
 */
export function parseAcres(text: string): number | undefined | null {
  const trimmed = text.trim().replaceAll(',', '');
  if (!trimmed) return undefined;
  const acres = PropertyCreateSchema.shape.acreage.unwrap().safeParse(Number(trimmed));
  return acres.success ? acres.data : null;
}

/** A saved acreage as the field shows it (blank when the line's acres are used). */
export const acresText = (acreage: number | undefined) =>
  acreage === undefined ? '' : String(acreage);

/**
 * A new property's suggested name: the club's own for its first property (the migration names
 * the first after the club too), else none to type over.
 */
export const suggestedPropertyName = (clubName: string, count: number) =>
  count === 0 ? clubName : '';

/**
 * What the shared property rules make of a name, a typed acreage and a drawn line among the
 * club's other properties and the property's zones: the property to save (its name trimmed, its
 * line a closed polygon, its acreage when typed), or what to fix, the name first.
 */
export function checkProperty(
  draft: { name: string; acres: string; draw: DrawState },
  otherProperties: readonly Named[],
  itsZones: readonly Named[],
): PropertyFields | string {
  const name = PropertyCreateSchema.shape.name.safeParse(draft.name);
  if (!name.success) return textProblem(name.error.issues, PROPERTY_NAME_PROBLEM);
  const acreage = parseAcres(draft.acres);
  if (acreage === null) return PROPERTY_ACRES.problem;
  const subject = DRAW_SUBJECTS.property;
  const open = drawProblem(draft.draw, subject.rule);
  if (open) return drawStillNeeded(subject, open);
  const boundary = drawnPolygon(draft.draw);
  const found = propertyProblem({ boundary }, otherProperties, itsZones);
  if (found) return propertyProblemWords(found);
  return { name: name.data, boundary, acreage };
}

/**
 * A checked property's update as the club API takes it (the app's outbox and the web editor):
 * no acreage typed goes back to the line's (null clears the deeded figure).
 */
export const propertyUpdateOf = ({ acreage, ...fields }: PropertyFields): PropertyUpdate => ({
  ...fields,
  acreage: acreage ?? null,
});

/**
 * A club rename reaches its map (UI Director, 2026-12-11): each active property still named after
 * the club (its first property is, suggestedPropertyName) takes the new name, where the property
 * name rules allow it; one the admin named for itself keeps its name. The club API applies it
 * with the rename, so the web and the app see the same.
 */
export function propertiesRenamedWithClub(
  properties: readonly Pick<Property, 'id' | 'name' | 'active'>[],
  before: string,
  after: string,
): { id: string; name: string }[] {
  if (before === after || !PropertyUpdateSchema.safeParse({ name: after }).success) return [];
  return properties
    .filter((p) => p.active !== false && p.name === before)
    .map((p) => ({ id: p.id, name: after }));
}
