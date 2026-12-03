import {
  defaultSeason,
  HARVEST_SEX_LABELS,
  HARVEST_SEXES,
  harvestReport,
  isSeason,
  localDay,
  memberNames,
  pluralize,
  recentSeasons,
  seasonName,
  seasonOf,
  seasonPreset,
  type Area,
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
import { CircleAlert, ClipboardList, Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ClubApi } from '../api/types';
import { EmptyState } from '../components/EmptyState';
import { LabelledField } from '../components/LabelledField';
import { Loadable } from '../components/Loadable';
import { isOffline, useAsync } from '../components/useAsync';
import { Page } from '../components/Page';
import { toCsv } from '../csv';
import { saveFile } from '../download';
import { formatDay, TIME_ZONE } from '../format';

interface ClubHarvests {
  harvests: readonly Harvest[];
  members: readonly Member[];
  stands: readonly Stand[];
  areas: readonly Area[];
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

/**
 * Season summaries of the harvests members shared with the club (redesign spec 6.6), for a season
 * preset (the shared season rule) or a custom range: three summary Cards, then every harvest in a
 * DataTable. A new season loads at once: there is no Refresh.
 */
export function Harvests(props: { api: ClubApi }) {
  const today = localDay(new Date().toISOString(), TIME_ZONE);
  const [season, setSeason] = useState<Season>(() => defaultSeason(today));
  const [custom, setCustom] = useState(false);
  const preset = custom ? null : seasonPreset(season);
  // Loads again for each season picked (a custom range once its dates are in order).
  const loadKey = isSeason(season) ? `${season.from}/${season.to}` : null;
  const club = useAsync(
    async (): Promise<ClubHarvests> => {
      const [harvests, members, stands, areas] = await Promise.all([
        props.api.listHarvests(),
        props.api.listMembers(),
        props.api.listStands(),
        props.api.listAreas(),
      ]);
      return { harvests, members, stands, areas };
    },
    [props.api, loadKey],
    { keepLastOn: isOffline },
  );
  const seasons = recentSeasons(today, SEASONS_OFFERED);
  const data = club.status === 'ready' ? club.value : null;
  const report = useMemo(
    () => (data && isSeason(season) ? harvestReport(data.harvests, season, TIME_ZONE) : null),
    [data, season],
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

  return (
    <Page
      title="Harvests"
      description="Harvests that members shared with the club."
      // Only once the season has harvests to export.
      actions={
        report && report.total > 0 ? (
          <Button variant="ghost" onClick={exportCsv}>
            <Download aria-hidden />
            Export CSV
          </Button>
        ) : null
      }
    >
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <LabelledField label="Season" className="w-[200px]">
          {(field) => (
            <NativeSelect
              {...field}
              value={preset === null ? CUSTOM_RANGE.value : String(preset)}
              onChange={(e) => {
                const own = e.target.value === CUSTOM_RANGE.value;
                setCustom(own);
                // A custom range starts from the season on screen.
                if (!own) setSeason(seasonOf(Number(e.target.value)));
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
        {preset === null ? (
          <>
            <DateField
              label="Season starts"
              value={season.from}
              onChange={(from) => setSeason((s) => ({ ...s, from }))}
            />
            <DateField
              label="Season ends"
              value={season.to}
              onChange={(to) => setSeason((s) => ({ ...s, to }))}
            />
          </>
        ) : null}
      </div>
      <Loadable state={club} skeleton="stats">
        {(loaded) =>
          report ? (
            <Report report={report} data={loaded} names={names} />
          ) : (
            <Alert variant="destructive" role="alert">
              <CircleAlert aria-hidden />
              <AlertDescription>Pick a season end on or after its start.</AlertDescription>
            </Alert>
          )
        }
      </Loadable>
    </Page>
  );
}

/** One end of a custom range: a date Input, labelled. */
function DateField(props: { label: string; value: string; onChange: (day: string) => void }) {
  return (
    <LabelledField label={props.label} className="w-[180px] max-w-full">
      {(field) => (
        <Input
          {...field}
          type="date"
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
  rows.map((r) => `${r.label} ${r.count}`).join(' · ');

function Report(props: {
  report: HarvestReport;
  data: ClubHarvests;
  names: (userId: string) => string;
}) {
  const { report, data, names } = props;
  if (report.total === 0)
    return (
      <EmptyState icon={ClipboardList} title="No shared harvests in this season yet">
        Members log harvests in the app and choose to share them with the club.
      </EmptyState>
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
          line={`${breakdown(sexes)} · ${pluralize(report.byMember.length, 'member')}`}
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
          place: nameOf(data.stands, h.standId) || nameOf(data.areas, h.areaId),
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
      <span className="block max-w-[24ch] truncate text-muted-foreground" title={r.notes}>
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
    ['Date', 'Species', 'Sex', 'Member', 'Stand', 'Area', 'Notes'],
    ...report.harvests.map((h) => [
      localDay(h.harvestedAt, TIME_ZONE),
      h.species.trim(),
      HARVEST_SEX_LABELS[h.sex],
      names(h.userId),
      nameOf(data.stands, h.standId),
      nameOf(data.areas, h.areaId),
      h.notes ?? '',
    ]),
  ]);
}
