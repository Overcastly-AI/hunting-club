import { HARVEST_SEXES, HARVEST_SEX_LABELS } from '@huntclub/shared';
import { useContext, useState, type Dispatch, type SetStateAction } from 'react';
import { Text } from 'react-native';

import { useCheckInState } from '../checkin/CheckInRadio';
import { useClubOrNull } from '../club/ClubProvider';
import { OptionButtons } from '../components/OptionButtons';
import { makeUiStyles, uiText } from '../theme';
import {
  COMMON_SPECIES,
  EMPTY_DRAFT,
  draftProblem,
  harvestFromDraft,
  shareChoices,
  yourAudience,
  type HarvestDraft,
} from './form';
import { HarvestRadioContext, shareHarvest } from './HarvestRadio';
import { insertHarvest } from './harvests';
import { LOG_A_HARVEST } from './LogHarvestRow';
import { ShareChoice } from './ShareChoice';
import { harvestsChanged } from './useHarvests';
import { useShareTargets } from './useShareTargets';
import { Button, LiveText, Sheet, Tabs, TabsList, TabsTrigger, TextField } from '../ui';
import { useAppDatabase } from '../db/useAppDatabase';

type Props = { visible: boolean; onClose: () => void };

/** Log a harvest: private by default, saved on this phone; optionally shared over the radio. */
export function HarvestSheet({ visible, onClose }: Props) {
  const styles = useStyles();
  const { radio, draft, setDraft, status, problem, choices, share, logged, save } =
    useHarvestForm();
  const where = logged.placeLabel;

  return (
    <Sheet visible={visible} title={LOG_A_HARVEST} onClose={onClose}>
      <SpeciesAndSex draft={draft} setDraft={setDraft} />
      <Text style={styles.body}>
        {where ? `Where: ${where} (from your check-in)` : 'Where: not checked in'}
      </Text>
      <TextField
        label="Notes (optional)"
        value={draft.notes}
        onChangeText={(notes) => setDraft((d) => ({ ...d, notes }))}
        multiline
      />
      <ShareChoice
        radio={radio}
        choices={choices}
        value={share}
        onValueChange={(next) => setDraft((d) => ({ ...d, share: next }))}
        harvest={logged}
        addExactSpot={draft.addExactSpot}
        onAddExactSpotChange={(addExactSpot) => setDraft((d) => ({ ...d, addExactSpot }))}
      />
      <Button
        variant="default"
        label="Save harvest"
        onPress={() => void save()}
        disabled={!!problem}
        accessibilityHint={problem ?? undefined}
      />
      {problem && draft.species ? <Text style={styles.body}>{problem}</Text> : null}
      {status ? <LiveText style={styles.status}>{status}</LiveText> : null}
    </Sheet>
  );
}

/**
 * The harvest being logged, what it would share with, and Save: kept on this phone, then shared
 * over the radio if asked.
 */
function useHarvestForm() {
  const db = useAppDatabase();
  const radio = useContext(HarvestRadioContext);
  const club = useClubOrNull();
  const { current } = useCheckInState();
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [status, setStatus] = useState<string | null>(null);
  const problem = draftProblem(draft);
  const choices = shareChoices(useShareTargets(radio));
  // A choice that went away while the sheet was open (the party left) shares with no one.
  const share = choices.includes(draft.share) ? draft.share : 'none';
  const logged = harvestFromDraft(draft, current, 0, radio?.sharer);

  const save = async () => {
    if (problem) return;
    const now = Date.now();
    // Its zone is kept now: a share from My harvests later sends where it was taken.
    const harvest = harvestFromDraft(draft, current, now, radio?.sharer);
    const id = await insertHarvest(db, harvest, now);
    let message = 'Saved on this phone. Only you can see it.';
    if (share !== 'none' && radio) {
      const sent = await shareHarvest(radio, db, { ...harvest, id }, share, {
        addExactSpot: draft.addExactSpot,
        club,
      });
      message = sent
        ? `Saved and shared with ${yourAudience(share)}.`
        : 'Saved. Sharing didn’t go out; try again from My harvests.';
    }
    harvestsChanged();
    setDraft(EMPTY_DRAFT);
    setStatus(message);
  };
  return { radio, draft, setDraft, status, problem, choices, share, logged, save };
}

/** The species (a common one's button, or typed) and the sex. */
function SpeciesAndSex({
  draft,
  setDraft,
}: {
  draft: HarvestDraft;
  setDraft: Dispatch<SetStateAction<HarvestDraft>>;
}) {
  const styles = useStyles();
  return (
    <>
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
    </>
  );
}

const useStyles = makeUiStyles((ui) => ({
  stretch: { alignSelf: 'stretch' },
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  status: { ...uiText('body'), color: ui.colors.success },
}));
