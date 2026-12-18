// The time zones Club settings offers, named as an admin knows them ("Chicago (Central Time)"):
// the US's first, east to west (US_TIME_ZONES, UI review 2026-12-17), then the rest grouped by
// the region their IANA name starts with. From the browser's own Intl: no zone list beyond the
// US's is kept, and none is downloaded.
import { US_TIME_ZONES } from '@huntclub/shared';

export interface TimeZoneChoice {
  /** The IANA name saved with the club ("America/Chicago"). */
  zone: string;
  label: string;
}

export interface TimeZoneGroup {
  /** The IANA name's first part ("America"); zones without one go under "Other". */
  region: string;
  zones: TimeZoneChoice[];
}

const OTHER_REGION = 'Other';
/** The first group: the US's zones (US_TIME_ZONES). */
export const US_REGION = 'United States';
/** The group of a saved zone this browser lists under another name. */
const SAVED_REGION = 'Saved';

/** "Central Time": the zone's name the year round (no daylight-saving flip), when Intl has one. */
function genericName(zone: string): string | undefined {
  return new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longGeneric' })
    .formatToParts(new Date())
    .find((part) => part.type === 'timeZoneName')?.value;
}

/** "Chicago (Central Time)", or "Buenos Aires" where Intl only knows an offset. */
export function timeZoneLabel(zone: string): string {
  const place = (zone.split('/').at(-1) ?? zone).replaceAll('_', ' ');
  const name = genericName(zone);
  return name && !name.startsWith('GMT') && name !== place ? `${place} (${name})` : place;
}

let groups: TimeZoneGroup[] | undefined;

/**
 * Every zone the browser knows: the US's first, in their order, then the rest by region, each
 * region's zones by label (worked out once).
 */
function allTimeZoneGroups(): TimeZoneGroup[] {
  if (groups) return groups;
  const known = Intl.supportedValuesOf('timeZone');
  const us: readonly string[] = US_TIME_ZONES;
  const byRegion = new Map<string, TimeZoneChoice[]>();
  for (const zone of known) {
    if (us.includes(zone)) continue;
    const region = zone.includes('/') ? zone.slice(0, zone.indexOf('/')) : OTHER_REGION;
    byRegion.set(region, [...(byRegion.get(region) ?? []), { zone, label: timeZoneLabel(zone) }]);
  }
  groups = [...byRegion]
    .map(([region, zones]) => ({
      region,
      zones: zones.sort((a, b) => a.label.localeCompare(b.label)),
    }))
    .sort((a, b) => a.region.localeCompare(b.region));
  const usZones = us.filter((zone) => known.includes(zone));
  groups.unshift({
    region: US_REGION,
    zones: usZones.map((zone) => ({ zone, label: timeZoneLabel(zone) })),
  });
  return groups;
}

/**
 * The picker's groups. A zone saved under another name than this browser lists (an alias such as
 * "Asia/Calcutta") is offered too, first, so the saved choice always shows.
 */
export function timeZoneGroups(saved: string | undefined): TimeZoneGroup[] {
  const all = allTimeZoneGroups();
  if (!saved || all.some((g) => g.zones.some((z) => z.zone === saved))) return all;
  return [{ region: SAVED_REGION, zones: [{ zone: saved, label: timeZoneLabel(saved) }] }, ...all];
}
