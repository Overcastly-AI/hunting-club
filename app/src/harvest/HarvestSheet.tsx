import {
  ADD_EXACT_SPOT,
  ADD_EXACT_SPOT_HINT,
  HARVEST_SEXES,
  HARVEST_SEX_LABELS,
  yourAudienceSees,
} from '@huntclub/shared';
import { useContext, useState } from 'react';
import { Text } from 'react-native';

import { useCheckInState, useLocationSharing } from '../checkin/CheckInRadio';
import { OptionButtons } from '../components/OptionButtons';
import { makeUiStyles, uiText } from '../theme';
import {
  COMMON_SPECIES,
  EMPTY_DRAFT,
  SHARE_LABELS,
  type HarvestDraft,
  draftProblem,
  harvestFromDraft,
  harvestToShare,
  shareChoices,
} from './form';
import { HarvestRadioContext, shareHarvest, type HarvestRadio } from './HarvestRadio';
import { insertHarvest, type NewHarvest, type SharedWith } from './harvests';
import { LOG_A_HARVEST } from './LogHarvestRow';
import { harvestsChanged } from './useHarvests';
import { zoneOnlyWords } from '../map/place';
import { Button, ListRow, Sheet, Switch, Tabs, TabsList, TabsTrigger, TextField } from '../ui';
import { useAppDatabase } from '../db/useAppDatabase';

type Props = { visible: boolean; onClose: () => void };

/** Log a harvest: private by default, saved on this phone; optionally shared over the radio. */
export function HarvestSheet({ visible, onClose }: Props) {
  const styles = useStyles();
  const db = useAppDatabase();
  const radio = useContext(HarvestRadioContext);
  const { radio: checkInRadio, current } = useCheckInState();
  // Read again when the club's policy or Show my exact location changes (what a share sends).
  useLocationSharing(checkInRadio);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [status, setStatus] = useState<string | null>(null);
  const problem = draftProblem(draft);
  const choices = shareChoices(radio?.audience ?? 'party');
  const logged = harvestFromDraft(draft, current, 0, radio?.sharer);
  const where = logged.placeLabel;
  const sees = radio ? zoneOnlySees(radio, logged, draft) : null;

  const save = async () => {
    if (problem) return;
    const now = Date.now();
    // Its zone is kept now: a share from My harvests later sends where it was taken.
    const harvest = harvestFromDraft(draft, current, now, radio?.sharer);
    const id = await insertHarvest(db, harvest, now);
    let message = 'Saved on this phone. Only you can see it.';
    if (draft.share !== 'none' && radio) {
      const sent = await shareHarvest(radio, db, { ...harvest, id }, draft.share, {
        addExactSpot: draft.addExactSpot,
      });
      message = sent
        ? `Saved and shared with your ${SHARE_LABELS[draft.share].toLowerCase()}.`
        : 'Saved. Sharing didn’t go out; try again from My harvests.';
    }
    harvestsChanged();
    setDraft(EMPTY_DRAFT);
    setStatus(message);
  };

  return (
    <Sheet visible={visible} title={LOG_A_HARVEST} onClose={onClose}>
      <OptionButtons
        options={COMMON_SPECIES}
        selected={COMMON_SPECIES.find((s) => s === draft.species.trim())}
        onPress={(species) => setDraft((d) => ({ ...d, species }))}
      />
      <TextField
        label="Species"
        value={draft.species}
        onChangeText={(species) => setDraft((d) => ({ ...d, species }))}
      />
      <Tabs value={draft.sex} onValueChange={(sex) => setDraft((d) => ({ ...d, sex }))}>
        <TabsList style={styles.stretch}>
          {HARVEST_SEXES.map((sex) => (
            <TabsTrigger key={sex} value={sex} label={HARVEST_SEX_LABELS[sex]} />
          ))}
        </TabsList>
      </Tabs>
      <Text style={styles.body}>
        {where ? `Where: ${where} (from your check-in)` : 'Where: not checked in'}
      </Text>
      <TextField
        label="Notes (optional)"
        value={draft.notes}
        onChangeText={(notes) => setDraft((d) => ({ ...d, notes }))}
        multiline
      />
      <Tabs<SharedWith>
        value={draft.share}
        onValueChange={(share) => setDraft((d) => ({ ...d, share }))}
      >
        <TabsList style={styles.stretch}>
          {choices.map((share) => (
            <TabsTrigger key={share} value={share} label={SHARE_LABELS[share]} />
          ))}
        </TabsList>
      </Tabs>
      <Text style={styles.body}>
        {draft.share === 'none'
          ? 'Private: only on this phone.'
          : radio
            ? `Sends species, sex and where to your ${SHARE_LABELS[draft.share].toLowerCase()}.`
            : 'Connect your radio to share. It will be saved as private.'}
      </Text>
      {sees ? (
        <>
          <Text style={styles.body}>{sees.line}</Text>
          {sees.canAddExactSpot ? (
            <ListRow
              title={ADD_EXACT_SPOT}
              detail={ADD_EXACT_SPOT_HINT}
              action={
                <Switch
                  checked={draft.addExactSpot}
                  onCheckedChange={(addExactSpot) => setDraft((d) => ({ ...d, addExactSpot }))}
                  accessibilityLabel={ADD_EXACT_SPOT}
                />
              }
            />
          ) : null}
        </>
      ) : null}
      <Button
        variant="default"
        label="Save harvest"
        onPress={() => void save()}
        disabled={!!problem}
        accessibilityHint={problem ?? undefined}
      />
      {problem && draft.species ? <Text style={styles.body}>{problem}</Text> : null}
      {status ? (
        <Text accessibilityLiveRegion="polite" style={styles.status}>
          {status}
        </Text>
      ) : null}
    </Sheet>
  );
}

/**
 * Under the club's Zone only policy a share sends the zone by default (Location privacy): what
 * the party or club will see ("Your club sees: Zone 3", or the stand or spot once Add exact spot
 * is on), and whether there is a stand or spot to add. Null when the share sends the exact place
 * anyway (Exact, or Show my exact location on) or the harvest has no place.
 */
function zoneOnlySees(
  radio: HarvestRadio,
  logged: NewHarvest,
  draft: HarvestDraft,
): { line: string; canAddExactSpot: boolean } | null {
  if (draft.share === 'none' || radio.sharer.sharing() !== 'zone') return null;
  const where = radio.sharer.whereOf(harvestToShare(logged));
  if (!where) return null;
  const canAddExactSpot = !!(logged.pin || logged.standMeshId);
  const exact = canAddExactSpot && draft.addExactSpot && logged.placeLabel;
  return {
    line: yourAudienceSees(draft.share, exact || zoneOnlyWords(where, radio.names)),
    canAddExactSpot,
  };
}

const useStyles = makeUiStyles((ui) => ({
  stretch: { alignSelf: 'stretch' },
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  status: { ...uiText('body'), color: ui.colors.success },
}));
