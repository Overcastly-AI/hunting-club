// What a page looked like for a club the last time this device loaded it, so its next cold load
// draws its placeholder in that shape and nothing moves when the data comes (UI review
// 2026-12-09, round 4): Billing's plan, notice and offer (billingShape.ts), Stands and zones'
// role and counts (placesShape.ts). One helper for every page: kept per club in local storage
// (a cold load in a new tab, before any request, has it; index.html's first-paint script reads
// it too, firstPaintBuild.tsx), with the club opened last, as only the shape: an enum, a flag or
// a count, never a name, an id other than the club's, or anything the club's data says. Every
// storage call is guarded: without storage nothing is kept and the page draws its first-visit
// placeholder.

/** Each page that keeps its shape, by its name in the key. */
export const CLUB_SHAPE_PAGES = ['billing', 'places'] as const;
export type ClubShapePage = (typeof CLUB_SHAPE_PAGES)[number];

/** Where a shape is kept: this prefix, the page and the club's id. */
export const CLUB_SHAPE_PREFIX = 'hcm-shape:';
/** The club this device opened last, whose shapes a cold load draws (before the club loads). */
export const CLUB_SHAPE_CLUB = 'hcm-shape-club';

/** `page`'s key for `clubId`. */
export const clubShapeKey = (page: ClubShapePage, clubId: string) =>
  `${CLUB_SHAPE_PREFIX}${page}:${clubId}`;

/** A shape's fields: enums, flags and counts only. */
export type ClubShapeFields = Record<string, string | number | boolean | null>;

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * `page`'s shape for the club this device opened last, as `parse` reads the stored value (null:
 * not known, unreadable, or nothing kept).
 */
export function rememberedClubShape<T>(
  page: ClubShapePage,
  parse: (value: unknown) => T | null,
): T | null {
  try {
    const s = storage();
    const club = s?.getItem(CLUB_SHAPE_CLUB);
    const stored = club ? s?.getItem(clubShapeKey(page, club)) : null;
    return stored ? parse(JSON.parse(stored)) : null;
  } catch {
    return null;
  }
}

/** Keeps `clubId`'s `page` shape for its next cold load (blocked or full storage keeps nothing). */
export function rememberClubShape(
  page: ClubShapePage,
  clubId: string,
  shape: ClubShapeFields,
): void {
  try {
    const s = storage();
    s?.setItem(clubShapeKey(page, clubId), JSON.stringify(shape));
    s?.setItem(CLUB_SHAPE_CLUB, clubId);
  } catch {
    // Kept nowhere: the next cold load draws the first-visit placeholder.
  }
}

/** `value`'s field `name` when it is an object, else undefined. */
export const fieldOf = (value: unknown, name: string): unknown =>
  value && typeof value === 'object' ? (value as Record<string, unknown>)[name] : undefined;

/**
 * A placeholder part's condition (a page's parts table): for each axis of the page's shape it
 * names, the values that draw it.
 */
export type ShapePartWhen = Readonly<Record<string, readonly (string | null)[]>>;

/** Whether the shape `state` draws a part: every axis `when` names holds the state's value. */
export const shapePartShown = (when: ShapePartWhen, state: Readonly<Record<string, unknown>>) =>
  Object.entries(when).every(([axis, values]) =>
    (values as readonly unknown[]).includes(state[axis]),
  );

/**
 * The first paint's selectors that show the part `part` (named by `partAttribute`): one for each
 * combination of the values its axes name, as the attributes (`attributes`, by axis) the
 * first-paint script puts on <html> carry them (firstPaintBuild.tsx).
 */
export function shapePartSelectors(
  part: string,
  when: ShapePartWhen,
  attributes: Readonly<Record<string, string>>,
  partAttribute: string,
): string[] {
  let roots = ['html'];
  for (const [axis, values] of Object.entries(when))
    roots = roots.flatMap((root) =>
      values.map((value) => `${root}[${attributes[axis]}="${value}"]`),
    );
  return roots.map((root) => `${root} [${partAttribute}="${part}"]`);
}
