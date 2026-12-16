/** Short local date such as "Nov 30" (display only). */
export function formatShortDate(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Local clock time such as "6:52 AM" (display only; sun times come from sun.ts). */
export function formatClockTime(date: Date): string {
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours % 12 === 0 ? 12 : hours % 12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
}

/** "August 1, 2027" from an ISO instant, as a UTC calendar day (the web admin, legal dates). */
export function formatLongDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** "November 15, 2026" from a calendar day, YYYY-MM-DD (no time zone shift). */
export const formatLongDay = (day: string) => formatLongDate(`${day}T00:00:00.000Z`);

/**
 * This phone's or browser's IANA time zone (offline: it is the device's own setting), or null
 * where it cannot be read. The same call on Hermes (iOS and Android) and in browsers.
 */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** An IANA zone's shape ("America/Chicago", "UTC"): never a bare offset such as "+01:00". */
const IANA_ZONE_NAME = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/;

/** Whether `name` is an IANA time zone this runtime's Intl knows (no time zone library). */
export function isTimeZone(name: string): boolean {
  if (!IANA_ZONE_NAME.test(name)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** This device's time zone, else UTC where it cannot be read: a day is always a real calendar day. */
export const localTimeZone = (): string => deviceTimeZone() ?? 'UTC';

/**
 * The time zone a club's days are counted in (harvest days, seasons, weeks): the club's own, so an
 * admin away from the club sees the days its hunters did. A club saved before club time zones has
 * none: this device's, as before.
 */
export const clubTimeZone = (club: { timeZone?: string | undefined } | null | undefined): string =>
  club?.timeZone ?? localTimeZone();
