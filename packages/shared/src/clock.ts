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
