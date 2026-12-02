import {
  defaultSeason,
  HARVEST_SEX_LABELS,
  HARVEST_SEXES,
  harvestReport,
  isSeason,
  localDay,
  memberNames,
  recentSeasons,
  seasonName,
  seasonOf,
  seasonPreset,
  type Area,
  type CountRow,
  type Harvest,
  type HarvestReport,
  type Member,
  type Season,
  type Stand,
} from '@huntclub/shared';
import { ClipboardList, Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ClubApi } from '../api/types';
import { Loadable } from '../components/Loadable';
import { isOffline, useAsync } from '../components/useAsync';
import { Page } from '../components/Page';
import {
  Banner,
  Button,
  DataTable,
  EmptyState,
  Field,
  Input,
  Select,
  StatGrid,
  StatTile,
} from '../components/ui';
import { toCsv } from '../csv';
import { saveFile } from '../download';
import { formatDay, TIME_ZONE } from '../format';

interface ClubHarvests {
  harvests: readonly Harvest[];
  members: readonly Member[];
  stands: readonly Stand[];
  areas: readonly Area[];
}

/** The season's stat strip (harvests, species, members, weeks). */
export const SEASON_AT_A_GLANCE = 'Season at a glance';

/** How many seasons the picker offers: the one under way and those before it. */
const SEASONS_OFFERED = 5;

/** The picker's last choice: the admin's own dates (their state's season, or part of one). */
export const CUSTOM_RANGE = { value: 'custom', label: 'Custom range' } as const;

/**
 * Season summaries of the harvests members shared with the club, for a season preset (the
 * shared season rule) or a custom range. A new season loads at once: there is no Refresh.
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
          <Button icon={Download} onClick={exportCsv}>
            Export CSV
          </Button>
        ) : null
      }
    >
      <div className="filters">
        <Field label="Season" className="filters__season">
          <Select
            options={[
              ...seasons.map((year) => ({ value: String(year), label: seasonName(year) })),
              CUSTOM_RANGE,
            ]}
            value={preset === null ? CUSTOM_RANGE.value : String(preset)}
            onChange={(e) => {
              const own = e.target.value === CUSTOM_RANGE.value;
              setCustom(own);
              // A custom range starts from the season on screen.
              if (!own) setSeason(seasonOf(Number(e.target.value)));
            }}
          />
        </Field>
        {preset === null ? (
          <>
            <Field label="Season starts" className="filters__date">
              <Input
                type="date"
                value={season.from}
                onChange={(e) => setSeason((s) => ({ ...s, from: e.target.value }))}
              />
            </Field>
            <Field label="Season ends" className="filters__date">
              <Input
                type="date"
                value={season.to}
                onChange={(e) => setSeason((s) => ({ ...s, to: e.target.value }))}
              />
            </Field>
          </>
        ) : null}
      </div>
      <Loadable state={club} skeleton="stats">
        {() =>
          report ? (
            <Report report={report} names={names} />
          ) : (
            <div role="alert">
              <Banner tone="danger">Pick a season end on or after its start.</Banner>
            </div>
          )
        }
      </Loadable>
    </Page>
  );
}

function Report(props: { report: HarvestReport; names: (userId: string) => string }) {
  const { report, names } = props;
  return (
    <>
      {report.total === 0 ? (
        <EmptyState icon={ClipboardList} title="No shared harvests in this season yet">
          Members log harvests in the app and choose to share them with the club.
        </EmptyState>
      ) : (
        <>
          <StatGrid aria-label={SEASON_AT_A_GLANCE}>
            <StatTile label="Harvests" value={report.total} />
            <StatTile label="Species" value={report.bySpecies.length} />
            <StatTile label="Members" value={report.byMember.length} />
            <StatTile
              label="Weeks with a harvest"
              value={report.byWeek.filter((w) => w.count > 0).length}
            />
          </StatGrid>
          <div className="count-tables">
            <CountTable title="By species" heading="Species" rows={report.bySpecies} />
            <CountTable
              title="By sex"
              heading="Sex"
              rows={HARVEST_SEXES.map((sex) => ({
                key: sex,
                label: HARVEST_SEX_LABELS[sex],
                count: report.bySex[sex],
              }))}
            />
            <CountTable
              title="By member"
              heading="Member"
              rows={report.byMember
                .map((r) => ({ ...r, label: names(r.key) }))
                .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))}
            />
            <CountTable
              title="By week"
              heading="Week of"
              rows={report.byWeek.map((r) => ({ ...r, label: formatDay(r.key) }))}
            />
          </div>
        </>
      )}
    </>
  );
}

function CountTable(props: { title: string; heading: string; rows: readonly CountRow[] }) {
  return (
    <section className="count-table" aria-label={props.title}>
      <h2 className="section-title">{props.title}</h2>
      <DataTable
        caption={`Harvests ${props.title.toLowerCase()}`}
        rows={props.rows}
        rowKey={(r) => r.key}
        columns={[
          { key: 'label', header: props.heading, cell: (r) => r.label },
          {
            key: 'count',
            header: 'Harvests',
            cell: (r) => <span className="text-readout-inline">{r.count}</span>,
          },
        ]}
      />
    </section>
  );
}

/** One row per harvest in the season: what a club keeps for its own records. */
function harvestCsv(
  report: HarvestReport,
  data: ClubHarvests,
  names: (userId: string) => string,
): string {
  const place = (list: readonly { id: string; name: string }[], id?: string) =>
    (id && list.find((p) => p.id === id)?.name) ?? '';
  return toCsv([
    ['Date', 'Species', 'Sex', 'Member', 'Stand', 'Area', 'Notes'],
    ...report.harvests.map((h) => [
      localDay(h.harvestedAt, TIME_ZONE),
      h.species.trim(),
      HARVEST_SEX_LABELS[h.sex],
      names(h.userId),
      place(data.stands, h.standId),
      place(data.areas, h.areaId),
      h.notes ?? '',
    ]),
  ]);
}
