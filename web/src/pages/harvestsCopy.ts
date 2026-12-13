// The Harvests page's words: its toolbar, Export CSV and what it says without harvests.
import type { Season } from '@huntclub/shared';
import { formatShortDay } from '../format';

/** The season's summary Cards (Total, By species, By stand), a list named for screen readers. */
export const SEASON_AT_A_GLANCE = 'Season at a glance';

/** The picker's last choice: the admin's own dates (their state's season, or part of one). */
export const CUSTOM_RANGE = { value: 'custom', label: 'Custom range' } as const;

/** The date-range trigger's and its Popover's name. */
export const SEASON_DATES = 'Season dates';
/** The toolbar's control that loads the harvests again (members share them from the field). */
export const REFRESH = 'Refresh';

/** The header's one action: the season's harvests as a CSV file. */
export const EXPORT_CSV = 'Export CSV';
/**
 * Why Export CSV is unavailable, said under it (its description) and in its tooltip. A season
 * the shared rule refuses says that rule's own words (seasonProblem).
 */
export const EXPORT_UNAVAILABLE = {
  loading: 'The harvests are still loading.',
  failed: "The harvests didn't load.",
  none: 'No shared harvests in this season to export.',
} as const;

/** Said while the season has no shared harvests. */
export const NO_HARVESTS = {
  title: 'No shared harvests in this season yet',
  steps: [
    'A member logs a harvest in the app, at a stand or on the move.',
    'They choose to share it with the club.',
    `It shows here once their phone has a connection. Use ${REFRESH} to check.`,
  ],
} as const;

/** A calendar day as a date Input gives it (empty while the admin clears the field). */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The range trigger's words while a date is cleared. */
export const NO_RANGE = 'Pick the dates';

/** "Nov 1 to Dec 3", with the years when the range crosses one ("Sep 1, 2026 to Jan 31, 2027"). */
export function rangeLabel(range: Season): string {
  if (!DAY.test(range.from) || !DAY.test(range.to)) return NO_RANGE;
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  return `${formatShortDay(range.from, !sameYear)} to ${formatShortDay(range.to, !sameYear)}`;
}
