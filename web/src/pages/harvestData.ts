// What the Harvests page loads (the club's shared harvests and the names they point at), and the
// season's harvests as a CSV file.
import {
  HARVEST_SEX_LABELS,
  localDay,
  type Harvest,
  type HarvestReport,
  type Member,
  type Stand,
  type Zone,
} from '@huntclub/shared';
import type { ClubApi } from '../api/types';
import { toCsv } from '../csv';
import { TIME_ZONE } from '../format';

export interface ClubHarvests {
  harvests: readonly Harvest[];
  members: readonly Member[];
  stands: readonly Stand[];
  zones: readonly Zone[];
}

/** The harvests and the members, stands and zones they name, loaded together. */
export async function loadClubHarvests(api: ClubApi): Promise<ClubHarvests> {
  const [harvests, members, stands, zones] = await Promise.all([
    api.listHarvests(),
    api.listMembers(),
    api.listStands(),
    api.listZones(),
  ]);
  return { harvests, members, stands, zones };
}

/** A place's name by id, or '' (a harvest away from a stand, or a place since deleted). */
export const nameOf = (list: readonly { id: string; name: string }[], id?: string) =>
  (id && list.find((p) => p.id === id)?.name) ?? '';

/** One row per harvest in the season: what a club keeps for its own records. */
export function harvestCsv(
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
