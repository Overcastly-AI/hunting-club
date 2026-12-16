import { useState } from 'react';

import { useClubOrNull } from '../club/ClubProvider';
import { recordCaught } from '../crash/recordCaught';
import { useAppDatabase } from '../db/useAppDatabase';
import type { Audience } from '../domain/audience';
import { makeUiStyles, uiText } from '../theme';
import { Button, LiveText, Sheet } from '../ui';
import { CLUB_GETS_IT_ONLINE, shareHarvest, type HarvestRadio } from './HarvestRadio';
import type { LocalHarvest } from './harvests';
import { harvestSummary } from './form';
import { ShareChoice } from './ShareChoice';
import { harvestsChanged } from './useHarvests';

/** The sheet's title and its button. */
export const SHARE_HARVEST = 'Share harvest';
/** Said in the sheet when the radio did not send it: it stays private. */
export const SHARE_FAILED = 'Sharing didn’t go out. It is still private; try again.';

type Props = {
  harvest: LocalHarvest;
  radio: HarvestRadio;
  /** Who it can go to now (useShareTargets): never empty. */
  targets: readonly Audience[];
  onClose: () => void;
};

/**
 * Share on a private harvest in My harvests: the same Party / Club choice as Log a harvest
 * (ShareChoice), then Share harvest. It closes once the radio has sent it, and the row then says
 * where it went; if it didn't go out it says so here (still private, or for the club, sent to it
 * online).
 */
export function ShareHarvestSheet({ harvest, radio, targets, onClose }: Props) {
  const styles = useStyles();
  const db = useAppDatabase();
  const club = useClubOrNull();
  const [picked, setPicked] = useState<Audience>(targets[0]!);
  const [addExactSpot, setAddExactSpot] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Why it is still here: the radio didn't send it (and whether the club gets it online). */
  const [missed, setMissed] = useState<string | null>(null);
  // A choice that went away while the sheet was open (the party left) falls back to the first.
  const share = targets.includes(picked) ? picked : targets[0]!;

  const send = async () => {
    setBusy(true);
    setMissed(null);
    try {
      const { overRadio, toClub } = await shareHarvest(radio, db, harvest, share, {
        addExactSpot,
        club,
      });
      harvestsChanged();
      if (overRadio) onClose();
      else setMissed(toClub ? CLUB_GETS_IT_ONLINE : SHARE_FAILED);
    } catch (error) {
      recordCaught(error);
      setMissed(SHARE_FAILED);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible title={SHARE_HARVEST} description={harvestSummary(harvest)} onClose={onClose}>
      <ShareChoice
        radio={radio}
        choices={targets}
        value={share}
        onValueChange={(next) => next !== 'none' && setPicked(next)}
        harvest={harvest}
        addExactSpot={addExactSpot}
        onAddExactSpotChange={setAddExactSpot}
      />
      <Button variant="default" label={SHARE_HARVEST} loading={busy} onPress={() => void send()} />
      {missed ? <LiveText style={styles.failed}>{missed}</LiveText> : null}
    </Sheet>
  );
}

const useStyles = makeUiStyles((ui) => ({
  failed: { ...uiText('body'), color: ui.colors.foreground },
}));
