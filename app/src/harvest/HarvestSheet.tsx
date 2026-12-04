import { HARVEST_SEXES, HARVEST_SEX_LABELS } from '@huntclub/shared';
import { useSQLiteContext } from 'expo-sqlite';
import { useContext, useState } from 'react';
import { Text } from 'react-native';

import { useCheckInState } from '../checkin/CheckInRadio';
import { OptionButtons } from '../components/OptionButtons';
import { makeUiStyles, uiText } from '../theme';
import {
  COMMON_SPECIES,
  EMPTY_DRAFT,
  SHARE_LABELS,
  draftProblem,
  harvestFromDraft,
  shareChoices,
} from './form';
import { HarvestRadioContext, shareHarvest } from './HarvestRadio';
import { insertHarvest, type SharedWith } from './harvests';
import { LOG_A_HARVEST } from './LogHarvestRow';
import { harvestsChanged } from './useHarvests';
import { Button, Sheet, Tabs, TabsList, TabsTrigger, TextField } from '../ui';

type Props = { visible: boolean; onClose: () => void };

/** Log a harvest: private by default, saved on this phone; optionally shared over the radio. */
export function HarvestSheet({ visible, onClose }: Props) {
  const styles = useStyles();
  const db = useSQLiteContext();
  const radio = useContext(HarvestRadioContext);
  const { current } = useCheckInState();
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [status, setStatus] = useState<string | null>(null);
  const problem = draftProblem(draft);
  const choices = shareChoices(radio?.audience ?? 'party');
  const where = harvestFromDraft(draft, current, 0).placeLabel;

  const save = async () => {
    if (problem) return;
    const now = Date.now();
    const harvest = harvestFromDraft(draft, current, now);
    const id = await insertHarvest(db, harvest, now);
    let message = 'Saved on this phone. Only you can see it.';
    if (draft.share !== 'none' && radio) {
      const sent = await shareHarvest(radio, db, { ...harvest, id }, draft.share);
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

const useStyles = makeUiStyles((ui) => ({
  stretch: { alignSelf: 'stretch' },
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  status: { ...uiText('body'), color: ui.colors.success },
}));
