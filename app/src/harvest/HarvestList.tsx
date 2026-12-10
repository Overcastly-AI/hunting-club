import { joinMeta } from '@huntclub/design';
import { useContext, useState } from 'react';

import { Lock, Share2, Users } from 'lucide-react-native';

import { HARVEST_SEX_LABELS, formatClockTime, formatShortDate } from '@huntclub/shared';
import { SHARE_LABELS } from './form';
import { HarvestRadioContext, shareHarvest } from './HarvestRadio';
import { HarvestSheet } from './HarvestSheet';
import type { LocalHarvest } from './harvests';
import { LogHarvestRow } from './LogHarvestRow';
import { harvestsChanged, useHarvests } from './useHarvests';
import { Button, ListGroup, ListRow, ListRowIcon } from '../ui';
import { useAppDatabase } from '../db/useAppDatabase';

/** The group's heading on the Club tab. */
export const MY_HARVESTS = 'My harvests';
/** Under Log a harvest while nothing is logged. */
export const NO_HARVESTS_YET =
  'Nothing logged yet. A harvest stays on this phone until you share it.';
/** The share button on a private harvest's row. */
export const SHARE_WITH_PARTY = 'Share with party';

/** One line about a harvest: "Deer · Male · Creek Stand · Nov 30, 6:52 AM". */
export function harvestSummary(h: LocalHarvest): string {
  const when = new Date(h.harvestedAt);
  return joinMeta([
    h.species,
    HARVEST_SEX_LABELS[h.sex],
    h.placeLabel,
    `${formatShortDate(when)}, ${formatClockTime(when)}`,
  ]);
}

/** Who sees a harvest: "Private", or "Shared with party". */
const sharedLabel = (h: LocalHarvest) =>
  h.sharedWith === 'none'
    ? SHARE_LABELS.none
    : `Shared with ${SHARE_LABELS[h.sharedWith].toLowerCase()}`;

/**
 * My harvests (Club tab): the Log a harvest row, then a row per harvest with who sees it; a
 * private one has a small Share button at its right when a radio can send it.
 */
export function HarvestList() {
  const db = useAppDatabase();
  const radio = useContext(HarvestRadioContext);
  const harvests = useHarvests();
  const [logging, setLogging] = useState(false);

  const share = async (h: LocalHarvest) => {
    if (radio && (await shareHarvest(radio, db, h, 'party'))) harvestsChanged();
  };

  return (
    <>
      <ListGroup title={MY_HARVESTS}>
        <LogHarvestRow key="log" onPress={() => setLogging(true)} />
        {harvests.length === 0 ? <ListRow key="none" title={NO_HARVESTS_YET} /> : null}
        {harvests.map((h) => (
          <ListRow
            key={h.id}
            leading={<ListRowIcon icon={h.sharedWith === 'none' ? Lock : Users} />}
            title={harvestSummary(h)}
            detail={sharedLabel(h)}
            action={
              h.sharedWith === 'none' && radio ? (
                <Button
                  variant="outline"
                  size="sm"
                  icon={Share2}
                  label="Share"
                  spoken={SHARE_WITH_PARTY}
                  onPress={() => void share(h)}
                />
              ) : null
            }
          />
        ))}
      </ListGroup>
      <HarvestSheet visible={logging} onClose={() => setLogging(false)} />
    </>
  );
}
