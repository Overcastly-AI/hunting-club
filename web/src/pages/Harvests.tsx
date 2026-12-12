import { joinMeta } from '@huntclub/design';
import {
  defaultSeason,
  describeAge,
  MINUTE_MS,
  HARVEST_SEX_LABELS,
  HARVEST_SEXES,
  harvestReport,
  localDay,
  memberNames,
  pluralize,
  recentSeasons,
  seasonName,
  seasonOf,
  seasonPreset,
  seasonProblem,
  SEASON_BOUNDS,
  type Zone,
  type Harvest,
  type HarvestReport,
  type Member,
  type Season,
  type Stand,
} from '@huntclub/shared';
import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import { Button } from '@huntclub/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@huntclub/ui/components/card';
import { DataTable, type DataTableColumn } from '@huntclub/ui/components/data-table';
import { Input } from '@huntclub/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@huntclub/ui/components/native-select';
import { Popover, PopoverContent, PopoverTrigger } from '@huntclub/ui/components/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@huntclub/ui/components/tooltip';
import { Calendar, CircleAlert, ClipboardList, Download, RefreshCw } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import type { ClubApi } from '../api/types';
import { EmptyState } from '../components/EmptyState';
import { LabelledField } from '../components/LabelledField';
import { Loadable } from '../components/Loadable';
import { QUERIES } from '../components/queryCache';
import { isOffline, useAsync } from '../components/useAsync';
import { Page } from '../components/Page';
import { toCsv } from '../csv';
import { saveFile } from '../download';
import { formatDay, formatShortDay, TIME_ZONE } from '../format';

interface ClubHarvests {
  harvests: readonly Harvest[];
  members: readonly Member[];
  stands: readonly Stand[];
  zones: readonly Zone[];
}

/** The season's summary Cards (Total, By species, By stand), a list named for screen readers. */
export const SEASON_AT_A_GLANCE = 'Season at a glance';

/** How many seasons the picker offers: the one under way and those before it. */
const SEASONS_OFFERED = 5;

/** The picker's last choice: the admin's own dates (their state's season, or part of one). */
export const CUSTOM_RANGE = { value: 'custom', label: 'Custom range' } as const;

/** A place's name by id, or '' (a harvest away from a stand, or a place since deleted). */
const nameOf = (list: readonly { id: string; name: string }[], id?: string) =>
  (id && list.find((p) => p.id === id)?.name) ?? '';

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

/**
 * Season summaries of the harvests members shared with the club (redesign spec 6.6), for a season
 * preset (the shared season rule) or a custom range. The toolbar: the Season picker, the season's
 * dates in a Popover (changing them makes a custom range), and at its right when the harvests
 * were loaded with Refresh. Then three summary Cards and every harvest in a DataTable.
 */
export function Harvests(props: { api: ClubApi }) {
  const today = localDay(new Date().toISOString(), TIME_ZONE);
  const [season, setSeason] = useState<Season>(() => defaultSeason(today));
  const [custom, setCustom] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  const preset = custom ? null : seasonPreset(season);
  const rangeProblem = seasonProblem(season);
  // Loads again for each season picked (a custom range once its dates are in order and range).
  const loadKey = rangeProblem ? null : `${season.from}/${season.to}`;
  const club = useAsync(
    async (): Promise<ClubHarvests> => {
      const [harvests, members, stands, zones] = await Promise.all([
        props.api.listHarvests(),
        props.api.listMembers(),
        props.api.listStands(),
        props.api.listZones(),
      ]);
      return { harvests, members, stands, zones };
    },
    [props.api, loadKey],
    { keepLastOn: isOffline, cache: `${QUERIES.harvests}:${loadKey}`, what: 'the harvests' },
  );
  const seasons = recentSeasons(today, SEASONS_OFFERED);
  const data = club.status === 'ready' ? club.value : null;
  // When the harvests on screen came from the club service: a cached season shows its own time
  // until the fresh load lands, and a load that fails offline keeps the last value and its time.
  const loadedAt = club.status === 'ready' ? (club.loadedAt ?? null) : null;
  const report = useMemo(
    () => (data && !rangeProblem ? harvestReport(data.harvests, season, TIME_ZONE) : null),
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

  // No club (or none this account may read): only the header and what to do first, never a
  // season picker, Export or Refresh for harvests that cannot exist (UI Director, 2026-12-11).
  const clubless = club.status === 'noClub' || club.status === 'noAccess';
  // The season's range is refused: said once, inside the dates' Popover while it is open (so it
  // never hides the words), else on the page (UAT 2026-12-11).
  const rangeAlert = rangeProblem ? (
    <Alert variant="destructive" role="alert">
      <CircleAlert aria-hidden />
      <AlertDescription>{rangeProblem}</AlertDescription>
    </Alert>
  ) : null;
  if (clubless)
    return (
      <Page title="Harvests" description="Harvests that members shared with the club.">
        <Loadable state={club}>{() => null}</Loadable>
      </Page>
    );
  return (
    <Page
      title="Harvests"
      description="Harvests that members shared with the club."
      // Always there, so the header keeps its shape; unavailable (and why) without harvests.
      actions={
        <ExportButton
          onExport={exportCsv}
          unavailable={
            club.status === 'error'
              ? EXPORT_UNAVAILABLE.failed
              : !data
                ? EXPORT_UNAVAILABLE.loading
                : !report
                  ? rangeProblem
                  : report.total === 0
                    ? EXPORT_UNAVAILABLE.none
                    : null
          }
        />
      }
    >
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <LabelledField label="Season" className="w-tag">
          {(field) => (
            <NativeSelect
              {...field}
              value={preset === null ? CUSTOM_RANGE.value : String(preset)}
              onChange={(e) => {
                const own = e.target.value === CUSTOM_RANGE.value;
                setCustom(own);
                // A custom range starts from the season on screen, its dates open to change.
                if (own) setRangeOpen(true);
                else setSeason(seasonOf(Number(e.target.value)));
              }}
            >
              {seasons.map((year) => (
                <NativeSelectOption key={year} value={String(year)}>
                  {seasonName(year)}
                </NativeSelectOption>
              ))}
              <NativeSelectOption value={CUSTOM_RANGE.value}>
                {CUSTOM_RANGE.label}
              </NativeSelectOption>
            </NativeSelect>
          )}
        </LabelledField>
        <Popover open={rangeOpen} onOpenChange={setRangeOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" className="h-field tabular-nums">
              <Calendar aria-hidden />
              <span className="sr-only">{SEASON_DATES}: </span>
              {rangeLabel(season)}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            collisionPadding={16}
            className="grid w-auto max-w-[min(var(--container-hint),calc(100vw-2rem))] gap-3"
            aria-label={SEASON_DATES}
          >
            {/* Changing a date makes the range the admin's own (the Season picker says so). */}
            <DateField
              label="Season starts"
              value={season.from}
              onChange={(from) => {
                setCustom(true);
                setSeason((s) => ({ ...s, from }));
              }}
            />
            <DateField
              label="Season ends"
              value={season.to}
              onChange={(to) => {
                setCustom(true);
                setSeason((s) => ({ ...s, to }));
              }}
            />
            {rangeOpen ? rangeAlert : null}
          </PopoverContent>
        </Popover>
        <div className="ml-auto flex items-center gap-2">
          {loadedAt === null ? null : <UpdatedAgo at={loadedAt} />}
          <Button
            variant="ghost"
            size="sm"
            onClick={club.reload}
            disabled={club.status === 'loading'}
          >
            <RefreshCw aria-hidden />
            {REFRESH}
          </Button>
        </div>
      </div>
      <Loadable state={club} skeleton="stats">
        {(loaded) =>
          report ? (
            <Report report={report} data={loaded} names={names} />
          ) : rangeOpen ? null : (
            rangeAlert
          )
        }
      </Loadable>
    </Page>
  );
}

/**
 * Export CSV, in the header whether or not there is anything to export. While there is not, it
 * is disabled and says why: in its accessible description and in a tooltip on hover (the
 * tooltip's trigger is a wrapper, since a disabled button takes no pointer events).
 */
function ExportButton(props: { onExport: () => void; unavailable: string | null }) {
  const reason = useId();
  const button = (
    <Button
      variant="ghost"
      onClick={props.onExport}
      disabled={props.unavailable !== null}
      aria-describedby={props.unavailable === null ? undefined : reason}
    >
      <Download aria-hidden />
      {EXPORT_CSV}
    </Button>
  );
  if (props.unavailable === null) return button;
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <span data-slot="export-unavailable" className="inline-flex">
            {button}
          </span>
        </TooltipTrigger>
        <TooltipContent>{props.unavailable}</TooltipContent>
      </Tooltip>
      <span id={reason} className="sr-only">
        {props.unavailable}
      </span>
    </>
  );
}

/** "Updated 2 minutes ago", kept current once a minute. */
function UpdatedAgo(props: { at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => clearInterval(timer);
  }, [props.at]);
  return (
    <p className="m-0 text-small text-muted-foreground">
      Updated {describeAge(Math.max(0, now - props.at)).spoken}
    </p>
  );
}

/** One end of a custom range: a date Input, labelled. */
function DateField(props: { label: string; value: string; onChange: (day: string) => void }) {
  return (
    <LabelledField label={props.label} className="w-tag max-w-full">
      {(field) => (
        <Input
          {...field}
          type="date"
          min={SEASON_BOUNDS.earliest}
          max={SEASON_BOUNDS.latest}
          className="tabular-nums"
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
      )}
    </LabelledField>
  );
}

/** "Deer 4 · Turkey 1": a summary Card's breakdown line, most first. */
const breakdown = (rows: readonly { label: string; count: number }[]) =>
  joinMeta(rows.map((r) => `${r.label} ${r.count}`));

function Report(props: {
  report: HarvestReport;
  data: ClubHarvests;
  names: (userId: string) => string;
}) {
  const { report, data, names } = props;
  if (report.total === 0)
    return (
      <EmptyState
        icon={ClipboardList}
        title={NO_HARVESTS.title}
        placement="page"
        steps={NO_HARVESTS.steps}
      />
    );
  const sexes = HARVEST_SEXES.filter((sex) => report.bySex[sex] > 0).map((sex) => ({
    label: HARVEST_SEX_LABELS[sex],
    count: report.bySex[sex],
  }));
  const atStands = report.byStand.reduce((sum, r) => sum + r.count, 0);
  const stands = [
    ...report.byStand.map((r) => ({
      ...r,
      label: nameOf(data.stands, r.key) || 'A stand since removed',
    })),
    ...(report.total > atStands
      ? [{ label: 'Away from a stand', count: report.total - atStands }]
      : []),
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <ul
        aria-label={SEASON_AT_A_GLANCE}
        className="m-0 grid list-none gap-4 p-0 docked:grid-cols-3"
      >
        <SummaryCard
          title="Total"
          value={report.total}
          line={joinMeta([breakdown(sexes), pluralize(report.byMember.length, 'member')])}
        />
        <SummaryCard
          title="By species"
          value={report.bySpecies.length}
          line={breakdown(report.bySpecies)}
        />
        <SummaryCard title="By stand" value={report.byStand.length} line={breakdown(stands)} />
      </ul>
      <DataTable
        caption="Harvests in the season"
        columns={harvestColumns}
        data={report.harvests.map((h) => ({
          harvest: h,
          day: localDay(h.harvestedAt, TIME_ZONE),
          species: h.species.trim(),
          hunter: names(h.userId),
          place: nameOf(data.stands, h.standId) || nameOf(data.zones, h.areaId),
          notes: h.notes ?? '',
        }))}
        getRowId={(r) => r.harvest.id}
        initialSorting={[{ id: 'day', desc: true }]}
      />
    </div>
  );
}

/** A summary Card: its title 13/500 muted, the figure 24/32 tabular, a 13 muted breakdown. */
function SummaryCard(props: { title: string; value: number; line: string }) {
  return (
    <li className="contents">
      <Card className="gap-1 px-4">
        <CardHeader className="px-0">
          <CardTitle className="text-small font-medium text-muted-foreground">
            {props.title}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-1 px-0">
          <p className="m-0 text-stat tabular-nums">{props.value}</p>
          <p className="m-0 text-small text-muted-foreground">{props.line}</p>
        </CardContent>
      </Card>
    </li>
  );
}

interface HarvestRow {
  harvest: Harvest;
  day: string;
  species: string;
  hunter: string;
  place: string;
  notes: string;
}

const harvestColumns: DataTableColumn<HarvestRow>[] = [
  {
    accessorKey: 'day',
    header: 'Date',
    meta: { stack: 'line' },
    cell: ({ row: { original: r } }) => <span className="tabular-nums">{formatDay(r.day)}</span>,
  },
  {
    accessorKey: 'species',
    header: 'Species',
    meta: { stack: 'title' },
    cell: ({ row: { original: r } }) => <span className="font-medium">{r.species}</span>,
  },
  { accessorKey: 'hunter', header: 'Hunter' },
  {
    accessorKey: 'place',
    header: 'Stand or place',
    cell: ({ row: { original: r } }) =>
      r.place || <span className="text-muted-foreground">Not recorded</span>,
  },
  {
    accessorKey: 'notes',
    header: 'Notes',
    enableSorting: false,
    meta: { stack: 'none' },
    cell: ({ row: { original: r } }) => (
      <span className="block max-w-tag truncate text-muted-foreground" title={r.notes}>
        {r.notes}
      </span>
    ),
  },
];

/** One row per harvest in the season: what a club keeps for its own records. */
function harvestCsv(
  report: HarvestReport,
  data: ClubHarvests,
  names: (userId: string) => string,
): string {
  return toCsv([
    ['Date', 'Species', 'Sex', 'Member', 'Stand', 'Zone', 'Notes'],
    ...report.harvests.map((h) => [
      localDay(h.harvestedAt, TIME_ZONE),
      h.species.trim(),
      HARVEST_SEX_LABELS[h.sex],
      names(h.userId),
      nameOf(data.stands, h.standId),
      nameOf(data.zones, h.areaId),
      h.notes ?? '',
    ]),
  ]);
}
