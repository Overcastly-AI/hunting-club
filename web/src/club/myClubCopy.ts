import { ADMIN_PAGES, EDIT_MENU, pluralize } from '@huntclub/shared';

/** The page's name (its nav item and heading before there is a club). */
export const MY_CLUB_TITLE = ADMIN_PAGES.club;

/**
 * What the web says in place of live positions, which only ever travel over the mesh: one line,
 * and a link to get the app.
 */
export const OUT_NOW_EMPTY = {
  line: 'Live in the app only.',
  link: 'Get the app',
} as const;

/** The overdue alert in one line, and (behind its details button) the whole rule. */
export const overdueLine = (graceMinutes: number) => ({
  line: `Overdue alert at sunset + ${graceMinutes} min.`,
  details: `The overdue alert goes to the club if anyone is still checked in at sunset plus ${pluralize(graceMinutes, 'minute')}.`,
  label: 'About the overdue alert',
});

/** The "+" menu beside Stands and zones: add a stand, a zone or a property. */
export const PLACES_MENU = EDIT_MENU.open.name;
/** Its visible word, beside the "+" (the start of its name, so voice control finds it). */
export const PLACES_MENU_LABEL = EDIT_MENU.open.label;

/** The map with nothing on it yet, for a member (an admin is offered the draw tool instead). */
export const MAP_EMPTY = {
  title: 'Nothing on the map yet',
  line: 'The properties, zones and stands show here once a club admin draws them.',
} as const;

/** The Stands and zones line for an admin whose club has no property yet. */
export const NO_LINE = `No property yet. Find the property on the map, then ${EDIT_MENU.addProperty}.`;

/** The peek's chip: how many to-dos need the admin. */
export const needsYouChip = (n: number) => `${n} ${n === 1 ? 'needs' : 'need'} you`;

/** Needs you with nothing in it. */
export const NEEDS_YOU_EMPTY = {
  title: 'Nothing needs you',
  line: 'Billing, guest passes, invites and map packs show here when they need you.',
} as const;

/**
 * Said in Today before the club is anywhere on the map (UI Director, 2026-12-11), instead of
 * dashes: the times need a place.
 */
export const NO_SUN_YET =
  'Sunrise, sunset and the overdue alert appear once you draw your property line.';
