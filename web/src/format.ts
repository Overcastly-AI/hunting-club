import { deviceTimeZone, formatLongDate, formatLongDay } from '@huntclub/shared/clock';
import { localDay } from '@huntclub/shared/harvestReport';

/** "August 1, 2027" from an ISO date (the shared formatter, also used for legal dates). */
export const formatDate = formatLongDate;

/**
 * The admin's own time zone: harvest days and weeks are local calendar days. UTC where the
 * browser cannot say (as formatDate's days are), so a day is always a real calendar day.
 */
export const TIME_ZONE = deviceTimeZone() ?? 'UTC';

/** "November 15, 2026" from a calendar day, YYYY-MM-DD (no time zone shift). */
export const formatDay = formatLongDay;

/** "November 15, 2026": the admin's local calendar day of an instant (a harvest's date). */
export const formatLocalDay = (iso: string) => formatDay(localDay(iso, TIME_ZONE));

/** "Nov 1" (or "Nov 1, 2026" `withYear`) from a calendar day, YYYY-MM-DD: a range's ends. */
export const formatShortDay = (day: string, withYear = false) =>
  new Date(`${day}T00:00:00.000Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });

/** "Thu, Dec 3": a day as a panel's heading names it (Today on My club). */
export const formatWeekday = (at: number) =>
  new Date(at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
