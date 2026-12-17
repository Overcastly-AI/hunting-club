import { useContext, useState } from 'react';

import { Lock, Share2, Users } from 'lucide-react-native';

import { useClubOrNull } from '../club/ClubProvider';
import { SHARE_LABELS, harvestSummary, harvestTimeZone, yourAudience } from './form';
import type { Audience } from '../domain/audience';
import { HarvestRadioContext } from './HarvestRadio';
import { HarvestSheet } from './HarvestSheet';
import type { ClubUpload, LocalHarvest } from './harvests';
import { LogHarvestRow } from './LogHarvestRow';
import { SHARE_HARVEST, ShareHarvestSheet } from './ShareHarvestSheet';
import { useHarvests } from './useHarvests';
import { useShareTargets } from './useShareTargets';
import { Button, ListGroup, ListRow, ListRowIcon } from '../ui';

/** The group's heading on the Club tab. */
export const MY_HARVESTS = 'My harvests';
/** Under Log a harvest while nothing is logged. */
export const NO_HARVESTS_YET =
  'Nothing logged yet. A harvest stays on this phone until you share it.';
/** The share button on a private harvest's row (spoken in full: "Share harvest"). */
export const SHARE = 'Share';

/**
 * A shared harvest's row: "Shared with your party" or "Shared with your club", as the sheet says
 * it went ("Saved and shared with your club."), over the radio or uploaded alike.
 */
export const sharedWithLabel = (target: Audience) => `Shared with ${yourAudience(target)}`;

/**
 * Where a harvest shared with the club is on its way to the club (harvest/clubUpload.ts): the
 * web's Harvests page lists it once the club has it; one the club refused is not sent again.
 */
export const CLUB_UPLOAD_LABELS: Record<ClubUpload, string> = {
  queued: 'Waiting for signal',
  uploaded: sharedWithLabel('club'),
  refused: 'Not saved by the club',
};

/**
 * Who sees a harvest, as saved when the radio sent it: "Private", or who it was shared with
 * (sharedWithLabel); one going to the club too says where its upload is (CLUB_UPLOAD_LABELS).
 */
export const sharedLabel = (h: LocalHarvest) =>
  h.clubUpload
    ? CLUB_UPLOAD_LABELS[h.clubUpload]
    : h.sharedWith === 'none'
      ? SHARE_LABELS.none
      : sharedWithLabel(h.sharedWith);

/**
 * The club a harvest shared with the club went to, as saved on this phone (offline too): the club
 * the radio hunts with, whose club harvests are shared and uploaded (ClubState.uploadHarvest).
 */
function useHarvestClub() {
  const state = useClubOrNull();
  const radioClubId = state?.radioClub?.clubId;
  return state?.clubs.find((c) => c.id === radioClubId) ?? null;
}

/**
 * My harvests (Club tab): the Log a harvest row, then a row per harvest with who sees it. A
 * private one has a small Share button at its right while there is someone to share it with (a
 * party, or the club the radio hunts with, over the radio); it opens the same Party / Club choice
 * as Log a harvest (ShareHarvestSheet).
 */
export function HarvestList() {
  const radio = useContext(HarvestRadioContext);
  const targets = useShareTargets(radio);
  const harvests = useHarvests();
  const club = useHarvestClub();
  const [logging, setLogging] = useState(false);
  const [sharing, setSharing] = useState<LocalHarvest | null>(null);
  const canShare = radio !== null && targets.length > 0;

  return (
    <>
      <ListGroup title={MY_HARVESTS}>
        <LogHarvestRow key="log" onPress={() => setLogging(true)} />
        {harvests.length === 0 ? <ListRow key="none" title={NO_HARVESTS_YET} /> : null}
        {harvests.map((h) => (
          <ListRow
            key={h.id}
            leading={<ListRowIcon icon={h.sharedWith === 'none' ? Lock : Users} />}
            title={harvestSummary(h, harvestTimeZone(h, club))}
            detail={sharedLabel(h)}
            action={
              h.sharedWith === 'none' && canShare ? (
                <Button
                  variant="outline"
                  size="sm"
                  icon={Share2}
                  label={SHARE}
                  spoken={SHARE_HARVEST}
                  onPress={() => setSharing(h)}
                />
              ) : null
            }
          />
        ))}
      </ListGroup>
      <HarvestSheet visible={logging} onClose={() => setLogging(false)} />
      {sharing && canShare ? (
        <ShareHarvestSheet
          harvest={sharing}
          radio={radio}
          targets={targets}
          onClose={() => setSharing(null)}
        />
      ) : null}
    </>
  );
}
