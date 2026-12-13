// The season's report on the Harvests page: three summary Cards over every harvest in a DataTable.
import { joinMeta } from '@huntclub/design';
import {
  HARVEST_SEX_LABELS,
  HARVEST_SEXES,
  localDay,
  pluralize,
  type Harvest,
  type HarvestReport,
} from '@huntclub/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@huntclub/ui/components/card';
import { DataTable, type DataTableColumn } from '@huntclub/ui/components/data-table';
import { ClipboardList } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { formatDay, TIME_ZONE } from '../format';
import { nameOf, type ClubHarvests } from './harvestData';
import { NO_HARVESTS, SEASON_AT_A_GLANCE } from './harvestsCopy';

type Names = (userId: string) => string;
type Breakdown = readonly { label: string; count: number }[];

/** "Deer 4 · Turkey 1": a summary Card's breakdown line, most first. */
const breakdown = (rows: Breakdown) => joinMeta(rows.map((r) => `${r.label} ${r.count}`));

/** The Total Card's count by sex, and the By stand Card's by stand (and away from one). */
function summaryBreakdowns(report: HarvestReport, data: ClubHarvests) {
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
  return { sexes, stands };
}

export function Report(props: { report: HarvestReport; data: ClubHarvests; names: Names }) {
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
  const { sexes, stands } = summaryBreakdowns(report, data);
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
        data={harvestRows(report, data, names)}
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

const harvestRows = (report: HarvestReport, data: ClubHarvests, names: Names): HarvestRow[] =>
  report.harvests.map((h) => ({
    harvest: h,
    day: localDay(h.harvestedAt, TIME_ZONE),
    species: h.species.trim(),
    hunter: names(h.userId),
    place: nameOf(data.stands, h.standId) || nameOf(data.zones, h.areaId),
    notes: h.notes ?? '',
  }));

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
