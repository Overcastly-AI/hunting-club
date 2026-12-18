// Season summaries of the harvests members shared with their club: one rule for the
// web admin (and the app later). Dates are the hunter's local calendar days in a
// given time zone, never legal shooting hours.
import type { Harvest, Member } from './club/club';
import { HARVEST_SEXES, type HarvestSex } from './enums';
import { DATE_PROBLEMS, SEASON_BOUNDS } from './dateBounds';
import { DAY_MS } from './time';

/** Plain words for harvest sex (app and web admin). */
export const HARVEST_SEX_LABELS: Record<HarvestSex, string> = {
  male: 'Male',
  female: 'Female',
  unknown: 'Not sure',
};

/** A season the admin picks: first and last calendar day, inclusive (YYYY-MM-DD). */
export interface Season {
  from: string;
  to: string;
}

export interface CountRow {
  /** Grouping key: species in lower case, a user id, or a week start (YYYY-MM-DD). */
  key: string;
  /** Shown text: the species as first written; same as key for the others. */
  label: string;
  count: number;
}

export interface HarvestReport {
  season: Season;
  /** The shared harvests in the season, oldest first. */
  harvests: Harvest[];
  total: number;
  bySpecies: CountRow[];
  bySex: Record<HarvestSex, number>;
  byMember: CountRow[];
  /** By stand id, most first (harvests taken away from a stand are not counted here). */
  byStand: CountRow[];
  /** Every week of the season (Sunday start), including weeks with none. */
  byWeek: CountRow[];
}

/** The calendar day (YYYY-MM-DD) of an instant in a time zone. */
export function localDay(iso: string, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
const dayString = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

/** The Sunday that starts a calendar day's week (YYYY-MM-DD). */
export function weekStart(day: string): string {
  const n = dayNumber(day);
  return dayString(n - new Date(n * DAY_MS).getUTCDay());
}

/**
 * The one season rule: a season opens on 1 September and closes on 31 January, and is known by
 * the year it opens. These are the presets; an admin whose state differs picks a custom range.
 */
const SEASON_DAYS = { opens: '09-01', closes: '01-31' } as const;

/** The year the season under way on `today` opened (or the last one, from February to August). */
export function seasonStartYear(today: string): number {
  const year = Number(today.slice(0, 4));
  return today.slice(5) >= SEASON_DAYS.opens ? year : year - 1;
}

/** The season that opens in `startYear`. */
export const seasonOf = (startYear: number): Season => ({
  from: `${startYear}-${SEASON_DAYS.opens}`,
  to: `${startYear + 1}-${SEASON_DAYS.closes}`,
});

/** "2026–27 season". */
export const seasonName = (startYear: number) =>
  `${startYear}–${String((startYear + 1) % 100).padStart(2, '0')} season`;

/** The season under way on `today` and the `count - 1` before it, newest first (start years). */
export const recentSeasons = (today: string, count: number): number[] =>
  Array.from({ length: count }, (_, i) => seasonStartYear(today) - i);

/** The start year of the preset season this range is exactly, or null (a custom range). */
export function seasonPreset(season: Season): number | null {
  const year = Number(season.from.slice(0, 4));
  const preset = seasonOf(year);
  return preset.from === season.from && preset.to === season.to ? year : null;
}

/** The default season: the one under way (or the last one, from February to August). */
export const defaultSeason = (today: string): Season => seasonOf(seasonStartYear(today));

/**
 * What is wrong with a season an admin picked, in the shared words (DATE_PROBLEMS), or null:
 * its days must be dates in order, within SEASON_BOUNDS and at most SEASON_BOUNDS.maxDays long.
 */
export function seasonProblem(season: Season): string | null {
  const from = dayNumber(season.from);
  const to = dayNumber(season.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) return DATE_PROBLEMS.seasonOrder;
  const inBounds =
    from >= dayNumber(SEASON_BOUNDS.earliest) &&
    to <= dayNumber(SEASON_BOUNDS.latest) &&
    to - from < SEASON_BOUNDS.maxDays;
  return inBounds ? null : DATE_PROBLEMS.seasonRange;
}

/** True when the season's days are valid, in order and in range (seasonProblem). */
export const isSeason = (season: Season): boolean => seasonProblem(season) === null;

function countBy(
  harvests: readonly Harvest[],
  keyOf: (h: Harvest) => string,
  labelOf: (h: Harvest) => string,
): CountRow[] {
  const rows = new Map<string, CountRow>();
  for (const h of harvests) {
    const key = keyOf(h);
    const row = rows.get(key) ?? { key, label: labelOf(h), count: 0 };
    row.count++;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Harvests per week of the season, every week listed (weeks with none count 0). */
function countByWeek(harvests: readonly Harvest[], season: Season, timeZone: string): CountRow[] {
  const weekCounts = new Map<string, number>();
  for (const h of harvests) {
    const week = weekStart(localDay(h.harvestedAt, timeZone));
    weekCounts.set(week, (weekCounts.get(week) ?? 0) + 1);
  }
  const byWeek: CountRow[] = [];
  for (let n = dayNumber(weekStart(season.from)); n <= dayNumber(season.to); n += 7) {
    const week = dayString(n);
    byWeek.push({ key: week, label: week, count: weekCounts.get(week) ?? 0 });
  }
  return byWeek;
}

/**
 * The season summary. Only harvests shared with the club count (an admin's own
 * private ones are left out), and only those taken on a day within the season.
 */
export function harvestReport(
  all: readonly Harvest[],
  season: Season,
  timeZone: string,
): HarvestReport {
  const from = dayNumber(season.from);
  const to = dayNumber(season.to);
  const harvests = all
    .filter((h) => h.shared)
    .filter((h) => {
      const day = dayNumber(localDay(h.harvestedAt, timeZone));
      return day >= from && day <= to;
    })
    .sort((a, b) => Date.parse(a.harvestedAt) - Date.parse(b.harvestedAt));

  const bySex = Object.fromEntries(HARVEST_SEXES.map((s) => [s, 0])) as Record<HarvestSex, number>;
  for (const h of harvests) bySex[h.sex]++;

  return {
    season,
    harvests,
    total: harvests.length,
    bySpecies: countBy(
      harvests,
      (h) => h.species.trim().toLowerCase(),
      (h) => h.species.trim(),
    ),
    bySex,
    byMember: countBy(
      harvests,
      (h) => h.userId,
      (h) => h.userId,
    ),
    byStand: countBy(
      harvests.filter((h) => h.standId),
      (h) => h.standId!,
      (h) => h.standId!,
    ),
    byWeek: countByWeek(harvests, season, timeZone),
  };
}

/** Who a harvest is shown as once its hunter has left the club. */
export const FORMER_MEMBER = 'Former member';

/** Display name by user id; people who have left the club are FORMER_MEMBER. */
export function memberNames(members: readonly Pick<Member, 'userId' | 'displayName'>[]) {
  const byId = new Map(members.map((m) => [m.userId, m.displayName]));
  return (userId: string): string => byId.get(userId) ?? FORMER_MEMBER;
}

/** How many harvests a stand's details list. */
export const RECENT_STAND_HARVESTS = 5;

/**
 * The latest harvests members shared with the club at one stand, newest first (an admin's own
 * private ones are left out, as in the season report).
 */
export function recentStandHarvests(
  all: readonly Harvest[],
  standId: string,
  limit: number = RECENT_STAND_HARVESTS,
): Harvest[] {
  return all
    .filter((h) => h.shared && h.standId === standId)
    .sort((a, b) => Date.parse(b.harvestedAt) - Date.parse(a.harvestedAt))
    .slice(0, limit);
}
