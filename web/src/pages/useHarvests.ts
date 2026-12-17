// The Harvests page's state: the season picked (a preset or the admin's own range), the club's
// harvests loaded for it, and the report and CSV export made from them.
import {
  defaultSeason,
  harvestReport,
  localDay,
  localTimeZone,
  memberNames,
  recentSeasons,
  seasonOf,
  seasonPreset,
  seasonProblem,
  type HarvestReport,
  type Season,
} from '@huntclub/shared';
import { useMemo, useState } from 'react';
import type { ClubApi } from '../api/types';
import { QUERIES } from '../components/queryCache';
import { isOffline, useAsync, type AsyncState } from '../components/useAsync';
import { saveFile } from '../download';
import { harvestCsv, loadClubHarvests, type ClubHarvests } from './harvestData';
import { CUSTOM_RANGE, EXPORT_UNAVAILABLE } from './harvestsCopy';

/** How many seasons the picker offers: the one under way and those before it. */
const SEASONS_OFFERED = 5;

/**
 * The Season picker and the dates' Popover: a preset, or the admin's own range. Until the admin
 * picks one, the season is the one under way where the club is (`clubZone`, once the club has
 * loaded; this browser's until then), so around 1 September an admin away from the club opens on
 * the club's season. A season the admin picked stays as picked.
 */
export function useSeasonChoice(clubZone: string | null) {
  const today = localDay(new Date().toISOString(), clubZone ?? localTimeZone());
  const [picked, setPicked] = useState<Season | null>(null);
  const [custom, setCustom] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  const season = picked ?? defaultSeason(today);
  const pick = (value: string) => {
    const own = value === CUSTOM_RANGE.value;
    setCustom(own);
    // A custom range starts from the season on screen, its dates open to change.
    if (own) setRangeOpen(true);
    setPicked(own ? season : seasonOf(Number(value)));
  };
  // Changing a date makes the range the admin's own (the Season picker says so).
  const setDay = (end: keyof Season, day: string) => {
    setCustom(true);
    setPicked((s) => ({ ...(s ?? season), [end]: day }));
  };
  return {
    season,
    preset: custom ? null : seasonPreset(season),
    rangeProblem: seasonProblem(season),
    seasons: recentSeasons(today, SEASONS_OFFERED),
    rangeOpen,
    setRangeOpen,
    pick,
    setDay,
  };
}
export type SeasonChoice = ReturnType<typeof useSeasonChoice>;

/** Why Export CSV is unavailable, or null while there is a season of harvests to export. */
function exportUnavailable(
  club: AsyncState<ClubHarvests>,
  report: HarvestReport | null,
  rangeProblem: string | null,
): string | null {
  if (club.status === 'error') return EXPORT_UNAVAILABLE.failed;
  if (club.status !== 'ready') return EXPORT_UNAVAILABLE.loading;
  if (!report) return rangeProblem;
  return report.total === 0 ? EXPORT_UNAVAILABLE.none : null;
}

/** The season's harvests, loaded again for each season picked, and what the page makes of them. */
export function useHarvests(api: ClubApi) {
  // The club's time zone once a load has said it, kept from then on (a failed reload never sends
  // the default season back to this browser's zone, so the season can never flip back and forth).
  const [clubZone, setClubZone] = useState<string | null>(null);
  const choice = useSeasonChoice(clubZone);
  const { season, rangeProblem } = choice;
  // Loads again for each season picked (a custom range once its dates are in order and range).
  const loadKey = rangeProblem ? null : `${season.from}/${season.to}`;
  const club = useAsync(() => loadClubHarvests(api), [api, loadKey], {
    keepLastOn: isOffline,
    cache: `${QUERIES.harvests}:${loadKey}`,
    what: 'the harvests',
  });
  const data = club.status === 'ready' ? club.value : null;
  // Set while rendering (React's "storing information from previous renders"), not in an effect:
  // the default season moves to the club's before the page paints its harvests.
  if (data && data.timeZone !== clubZone) setClubZone(data.timeZone);
  // When the harvests on screen came from the club service: a cached season shows its own time
  // until the fresh load lands, and a load that fails offline keeps the last value and its time.
  const loadedAt = club.status === 'ready' ? (club.loadedAt ?? null) : null;
  const report = useMemo(
    // In the club's time zone: a late-night harvest stays on its day, in its season and week.
    () => (data && !rangeProblem ? harvestReport(data.harvests, season, data.timeZone) : null),
    [data, season, rangeProblem],
  );
  const names = useMemo(() => memberNames(data?.members ?? []), [data]);
  const exportCsv = () =>
    report &&
    data &&
    saveFile(
      `harvests-${season.from}-to-${season.to}.csv`,
      harvestCsv(report, data, names),
      'text/csv;charset=utf-8',
    );
  const unavailable = exportUnavailable(club, report, rangeProblem);
  return { choice, club, loadedAt, report, names, exportCsv, unavailable };
}
