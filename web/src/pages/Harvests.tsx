import type { ClubApi } from '../api/types';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { Report } from './HarvestReport';
import {
  ExportButton,
  RangeAlert,
  RefreshHarvests,
  SeasonDates,
  SeasonSelect,
} from './HarvestsToolbar';
import { useHarvests } from './useHarvests';

const PAGE = { title: 'Harvests', description: 'Harvests that members shared with the club.' };

/**
 * Season summaries of the harvests members shared with the club (redesign spec 6.6), for a season
 * preset (the shared season rule) or a custom range. The toolbar: the Season picker, the season's
 * dates in a Popover (changing them makes a custom range), and at its right when the harvests
 * were loaded with Refresh. Then three summary Cards and every harvest in a DataTable.
 */
export function Harvests(props: { api: ClubApi }) {
  const { choice, club, loadedAt, report, names, exportCsv, unavailable } = useHarvests(props.api);
  // No club (or none this account may read): only the header and what to do first, never a
  // season picker, Export or Refresh for harvests that cannot exist (UI Director, 2026-12-11).
  if (club.status === 'noClub' || club.status === 'noAccess')
    return (
      <Page {...PAGE}>
        <Loadable state={club}>{() => null}</Loadable>
      </Page>
    );
  return (
    <Page
      {...PAGE}
      // Always there, so the header keeps its shape; unavailable (and why) without harvests.
      actions={<ExportButton onExport={exportCsv} unavailable={unavailable} />}
    >
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <SeasonSelect choice={choice} />
        <SeasonDates choice={choice} />
        <RefreshHarvests
          loadedAt={loadedAt}
          loading={club.status === 'loading'}
          onRefresh={club.reload}
        />
      </div>
      <Loadable state={club} skeleton="stats">
        {(loaded) =>
          report ? (
            <Report report={report} data={loaded} names={names} />
          ) : choice.rangeOpen ? null : (
            // The season's range is refused: said once, inside the dates' Popover while it is
            // open, else on the page (UAT 2026-12-11).
            <RangeAlert problem={choice.rangeProblem} />
          )
        }
      </Loadable>
    </Page>
  );
}
