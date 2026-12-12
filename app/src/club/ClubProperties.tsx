import { formatBytes, propertyLabel } from '@huntclub/shared';
import { router } from 'expo-router';
import { Map as MapIcon } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';

import { ListGroup, ListRow, ListRowIcon } from '../ui';
import { useClub, useClubMapPacks, usePropertySelection } from './ClubProvider';
import { clubCopy } from './copy';
import type { LocalClub, PlanProperty } from './store';

const copy = clubCopy.section;

/**
 * The club's properties as last synced (offline): each one's name and acreage over its map pack
 * on this phone and its size. For the club the radio hunts with (the one the Map tab draws), a
 * tap picks the property and shows it on the map, where Fit property fits it.
 */
export function ClubProperties({ club, onRadio }: { club: LocalClub; onRadio: boolean }) {
  const properties = useClubProperties(club);
  const packs = useClubMapPacks();
  const { selectProperty } = usePropertySelection();
  if (properties.length === 0) return null;
  return (
    <ListGroup title={copy.properties}>
      {properties.map((property) => {
        const own = packs.filter((p) => p.clubId === club.id && p.propertyId === property.id);
        const size = own.reduce((sum, p) => sum + p.sizeBytes, 0);
        const detail = own.length ? copy.packOnPhone(formatBytes(size)) : copy.noPackOnPhone;
        const title = propertyLabel(property);
        return (
          <ListRow
            key={property.id}
            leading={<ListRowIcon icon={MapIcon} />}
            title={title}
            detail={detail}
            {...(onRadio
              ? {
                  chevron: true,
                  accessibilityLabel: `${copy.showOnMap(property.name)}. ${title}. ${detail}`,
                  onPress: () => {
                    selectProperty(property.id);
                    router.navigate('/');
                  },
                }
              : { accessibilityLabel: `${title}. ${detail}` })}
          />
        );
      })}
    </ListGroup>
  );
}

/** Something of the club as saved on this phone, re-read after each sync. */
function useSavedClubData<T>(club: LocalClub, load: (clubId: string) => Promise<T>, initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    let live = true;
    void load(club.id).then((loaded) => live && setValue(loaded));
    return () => {
      live = false;
    };
  }, [club.id, club.syncedAt, load]);
  return value;
}

/** The club's properties as saved on this phone, re-read after each sync. */
function useClubProperties(club: LocalClub): PlanProperty[] {
  const { loadPlan } = useClub();
  const load = useCallback(
    async (clubId: string) => (await loadPlan(clubId)).properties,
    [loadPlan],
  );
  return useSavedClubData<PlanProperty[]>(club, load, []);
}

/** How many members the club's saved roster has (0 before the first sync), re-read after each. */
export function useMemberCount(club: LocalClub): number {
  const { loadMembers } = useClub();
  const load = useCallback(
    async (clubId: string) => (await loadMembers(clubId)).length,
    [loadMembers],
  );
  return useSavedClubData(club, load, 0);
}
