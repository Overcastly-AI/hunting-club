import { formatLongDate, formatLongDay, localTimeZone } from '@huntclub/shared/clock';
import { localDay } from '@huntclub/shared/harvestReport';

/** "August 1, 2027" from an ISO date (the shared formatter, also used for legal dates). */
export const formatDate = formatLongDate;

/** "November 15, 2026" from a calendar day, YYYY-MM-DD (no time zone shift). */
export const formatDay = formatLongDay;

/**
 * "November 15, 2026": the calendar day of an instant in a time zone. A harvest's is its club's
 * (clubTimeZone), wherever the admin is; else this browser's (the operator's messages).
 */
export const formatLocalDay = (iso: string, timeZone = localTimeZone()) =>
  formatDay(localDay(iso, timeZone));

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
