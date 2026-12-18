import { pluralize, type SiteVisitsReport } from '@huntclub/shared';
import { JOIN_PATH } from '@huntclub/shared/app';
import type { CountedPath } from '@huntclub/shared/siteAnalytics';
import { DataTable, type DataTableColumn } from '@huntclub/ui/components/data-table';
import { Footprints } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import type { ClubApi } from '../api/types';
import { EmptyState } from '../components/EmptyState';
import { Loadable } from '../components/Loadable';
import { QUERIES } from '../components/queryCache';
import { useAsync } from '../components/useAsync';
import { formatShortDay } from '../format';
import { OPERATOR_COPY } from './operatorCopy';

/** One bar of a day strip: its width, the gap after it, and the strip's height (px). */
const STRIP = { bar: 4, gap: 2, height: 28 } as const;

const count = (n: number) => n.toLocaleString('en-US');

/** A page's name as the operator reads it: its path, with the home and invite pages said. */
function pageName(path: CountedPath) {
  if (path === '/') return { name: '/', note: OPERATOR_COPY.home };
  if (path === JOIN_PATH) return { name: path, note: OPERATOR_COPY.invitePage };
  return { name: path, note: undefined };
}

interface PageRow {
  path: CountedPath;
  views: number;
  /** Views on each day of the span, oldest first. */
  daily: readonly { day: string; views: number }[];
}

/** Per page: its total over the span and its views each day (every day, zero included). */
function pageRows(report: SiteVisitsReport): PageRow[] {
  const byPath = new Map<CountedPath, number[]>();
  report.days.forEach((day, i) => {
    for (const { path, views } of day.paths) {
      const daily = byPath.get(path) ?? report.days.map(() => 0);
      daily[i] = views;
      byPath.set(path, daily);
    }
  });
  return [...byPath].map(([path, daily]) => ({
    path,
    views: daily.reduce((sum, n) => sum + n, 0),
    daily: daily.map((views, i) => ({ day: report.days[i]!.day, views })),
  }));
}

/**
 * The Operator area's site visits (GET /operator/site-visits), read-only: how many views each
 * page of the public site had over the last 30 days, a strip of its days like a trail camera's
 * tally (every strip on one scale, so pages compare), and the sites that sent visitors.
 */
export function SiteVisits(props: { api: ClubApi }) {
  const headingId = useId();
  const state = useAsync(() => props.api.getSiteVisits(), [props.api], {
    cache: QUERIES.siteVisits,
    accountWide: true,
    what: 'the site visits',
  });
  return (
    <section aria-labelledby={headingId} className="mt-10 grid gap-1">
      <h2 id={headingId} className="m-0 text-title">
        {OPERATOR_COPY.visits}
      </h2>
      <p className="m-0 max-w-prose text-label text-muted-foreground">{OPERATOR_COPY.visitsNote}</p>
      <Loadable state={state} skeleton="table">
        {(report) => <Report report={report} />}
      </Loadable>
    </section>
  );
}

function Report(props: { report: SiteVisitsReport }) {
  const { report } = props;
  const rows = pageRows(report);
  const total = rows.reduce((sum, r) => sum + r.views, 0);
  const span = `${formatShortDay(report.from)} to ${formatShortDay(report.to, true)}`;
  if (total === 0) {
    return (
      <EmptyState
        icon={Footprints}
        title={OPERATOR_COPY.emptyVisitsTitle}
        titleAs="h3"
        placement="page"
        className="mt-4"
      >
        {OPERATOR_COPY.emptyVisits}
      </EmptyState>
    );
  }
  // One scale for every strip: the busiest page-day is the full height.
  const peak = Math.max(...rows.flatMap((r) => r.daily.map((d) => d.views)));
  const columns = pageColumns(peak, span);
  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-8">
      <div className="grid gap-3">
        <p className="m-0 text-body">
          <span className="font-semibold tabular-nums">{count(total)}</span>{' '}
          {total === 1 ? 'page view' : 'page views'}, {span}
        </p>
        <DataTable
          caption={OPERATOR_COPY.pagesCaption}
          columns={columns}
          data={rows}
          getRowId={(r) => r.path}
          initialSorting={[{ id: 'views', desc: true }]}
        />
      </div>
      <Referrers report={report} />
      <ShareLinks report={report} />
      <FormSources report={report} />
    </div>
  );
}

/** The pages table's columns: each page's name, its views, and its strip of days (`span`). */
function pageColumns(peak: number, span: string): DataTableColumn<PageRow>[] {
  return [
    {
      accessorKey: 'path',
      header: OPERATOR_COPY.page,
      meta: { stack: 'title' },
      cell: ({ row: { original: r } }) => {
        const { name, note } = pageName(r.path);
        return (
          <span className="grid">
            <span className="font-medium">{name}</span>
            {note ? <span className="text-small text-muted-foreground">{note}</span> : null}
          </span>
        );
      },
    },
    {
      accessorKey: 'views',
      header: OPERATOR_COPY.views,
      meta: { stack: 'end' },
      cell: ({ row: { original: r } }) => (
        <span className="font-semibold tabular-nums">{count(r.views)}</span>
      ),
    },
    {
      id: 'daily',
      header: `${OPERATOR_COPY.eachDay}, ${span}`,
      enableSorting: false,
      // On a phone the strip sits under the page's name, the width of the row.
      meta: { stack: 'badge' },
      cell: ({ row: { original: r } }) => <DayStrip daily={r.daily} peak={peak} />,
    },
  ];
}

/**
 * A page's views each day as a strip of thin bars, oldest at the left; a day with none is a
 * hairline on the baseline. Hovering a bar names its day and count; the strip's name says the
 * busiest day for a screen reader (the table gives the total).
 */
function DayStrip(props: { daily: PageRow['daily']; peak: number }) {
  const { daily, peak } = props;
  const busiest = daily.reduce((best, d) => (d.views > best.views ? d : best), daily[0]!);
  const width = daily.length * (STRIP.bar + STRIP.gap) - STRIP.gap;
  const label = `Busiest day ${formatShortDay(busiest.day)}, ${pluralize(busiest.views, 'view')}`;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${width} ${STRIP.height}`}
      width={width}
      height={STRIP.height}
      className="block max-w-full"
    >
      {daily.map((d, i) => {
        const h = d.views === 0 ? 1 : Math.max(2, Math.round((d.views / peak) * STRIP.height));
        return (
          <rect
            key={d.day}
            x={i * (STRIP.bar + STRIP.gap)}
            y={STRIP.height - h}
            width={STRIP.bar}
            height={h}
            rx={d.views === 0 ? 0 : 1}
            className={d.views === 0 ? 'fill-border' : 'fill-primary'}
          >
            <title>{`${formatShortDay(d.day)}: ${pluralize(d.views, 'view')}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}

/** A tally's row as the table reads it: what it counts, said, and how many. */
interface TallyRow {
  id: string;
  name: string;
  count: number;
}

/** A tally's columns: what is counted (`label`) and its number (`unit`). */
const tallyColumns = (label: string, unit: string): DataTableColumn<TallyRow>[] => [
  {
    accessorKey: 'name',
    header: label,
    meta: { stack: 'title' },
    cell: ({ row: { original: r } }) => <span className="font-medium break-all">{r.name}</span>,
  },
  {
    accessorKey: 'count',
    header: unit,
    meta: { stack: 'end' },
    cell: ({ row: { original: r } }) => (
      <span className="font-semibold tabular-nums">{count(r.count)}</span>
    ),
  },
];

/** Counts over the span by what was counted, most first; `empty` when there are none. */
function Tally(props: {
  heading: string;
  note: string;
  caption: string;
  columns: DataTableColumn<TallyRow>[];
  rows: TallyRow[];
  empty?: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="grid gap-1">
      <h3 id={headingId} className="m-0 text-title">
        {props.heading}
      </h3>
      <p className="m-0 max-w-prose text-label text-muted-foreground">{props.note}</p>
      <DataTable
        className="mt-2"
        caption={props.caption}
        columns={props.columns}
        data={props.rows}
        getRowId={(r) => r.id}
        initialSorting={[{ id: 'count', desc: true }]}
        empty={props.empty}
      />
    </section>
  );
}

const referrerColumns = tallyColumns(OPERATOR_COPY.site, OPERATOR_COPY.views);

/** The sites that linked here most over the span, most first. */
function Referrers(props: { report: SiteVisitsReport }) {
  return (
    <Tally
      heading={OPERATOR_COPY.referrers}
      note={OPERATOR_COPY.referrersNote}
      caption={OPERATOR_COPY.referrersCaption}
      columns={referrerColumns}
      rows={props.report.referrers.map((r) => ({ id: r.host, name: r.host, count: r.views }))}
      empty={<p className="m-0 text-body text-muted-foreground">{OPERATOR_COPY.noReferrers}</p>}
    />
  );
}

const shareLinkColumns = tallyColumns(OPERATOR_COPY.sharedFrom, OPERATOR_COPY.views);

/** Views from shared links over the span, by where the link was shared (launch order B3). */
function ShareLinks(props: { report: SiteVisitsReport }) {
  return (
    <Tally
      heading={OPERATOR_COPY.shareLinks}
      note={OPERATOR_COPY.shareLinksNote}
      caption={OPERATOR_COPY.shareLinksCaption}
      columns={shareLinkColumns}
      rows={props.report.shareLinks.map((r) => ({
        id: r.share,
        name: OPERATOR_COPY.shareSources[r.share],
        count: r.views,
      }))}
    />
  );
}

const formSourceColumns = tallyColumns(OPERATOR_COPY.sentFrom, OPERATOR_COPY.sends);

/** Beta list forms sent over the span, by the page they were sent from (launch order S9). */
function FormSources(props: { report: SiteVisitsReport }) {
  return (
    <Tally
      heading={OPERATOR_COPY.formSources}
      note={OPERATOR_COPY.formSourcesNote}
      caption={OPERATOR_COPY.formSourcesCaption}
      columns={formSourceColumns}
      rows={props.report.formSources.map((r) => ({
        id: r.source,
        name: OPERATOR_COPY.formPages[r.source],
        count: r.sends,
      }))}
    />
  );
}
