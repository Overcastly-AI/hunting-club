/** The `timeZone` option, or none: on this device's own clock (exactOptionalPropertyTypes). */
const inZone = (timeZone: string | undefined) => (timeZone ? { timeZone } : {});

/**
 * Short date such as "Nov 30" (display only): the calendar day in `timeZone` (a club harvest's is
 * its club's, clubTimeZone), else on this device's clock.
 */
export function formatShortDate(date: Date, timeZone?: string): string {
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...inZone(timeZone),
  });
}

/** The hour (0 to 23) and minute of `date` in `timeZone`, else on this device's clock. */
function hourAndMinute(date: Date, timeZone: string | undefined) {
  if (!timeZone) return { hours: date.getHours(), minutes: date.getMinutes() };
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  }).formatToParts(date);
  const part = (type: 'hour' | 'minute') => Number(parts.find((p) => p.type === type)?.value);
  // Some Intl builds write midnight as hour 24 with hour12 false.
  return { hours: part('hour') % 24, minutes: part('minute') };
}

/**
 * Clock time such as "6:52 AM" (display only; sun times come from sun.ts): in `timeZone` (a club
 * harvest's is its club's), else on this device's clock.
 */
export function formatClockTime(date: Date, timeZone?: string): string {
  const { hours, minutes } = hourAndMinute(date, timeZone);
  return `${hours % 12 === 0 ? 12 : hours % 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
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

/**
 * The US's time zones as a club picks one, east to west (Eastern, Central, Mountain, Arizona's
 * Mountain without daylight saving, Pacific, Alaska, Hawaii): first in a time zone picker, ahead
 * of the world's (UI review 2026-12-17).
 */
export const US_TIME_ZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
] as const;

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
