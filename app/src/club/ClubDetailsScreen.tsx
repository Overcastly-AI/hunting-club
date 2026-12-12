import {
  CLUB_NAME_MAX,
  CLUB_SETTINGS,
  checkClubDetails,
  clubDetailsDraft,
  type ClubDetails,
  type ClubDetailsDraft,
  type ClubDetailsField,
} from '@huntclub/shared';
import { Save } from 'lucide-react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import { Screen } from '../components/Screen';
import { makeUiStyles, uiText } from '../theme';
import { Alert, Button, TextField } from '../ui';
import { useClub } from './ClubProvider';
import { LocationSharing } from './LocationSharing';
import type { LocalClub } from './store';

const words = CLUB_SETTINGS.details;

/**
 * Edit club (Club tab, a club admin's first row): the club's name, radio region and overdue
 * alert, saved together by the shared rules (checkClubDetails, as the web's Club settings), then
 * Location sharing, the Club tab's own control. A save works with no signal: it is kept on the
 * phone at once and queued in the club outbox, sent at the next sync (edits.ts). Admins only.
 */
export function ClubDetailsScreen({ clubId, onDone }: { clubId: string; onDone: () => void }) {
  const { clubs, saveClubDetails } = useClub();
  const club = clubs.find((c) => c.id === clubId);
  if (!club || club.role !== 'admin') return <Screen title={words.title} />;
  return (
    <ClubDetailsForm
      key={club.id}
      club={club}
      onSave={async (details) => {
        await saveClubDetails(club.id, details);
        onDone();
      }}
    />
  );
}

function ClubDetailsForm({
  club,
  onSave,
}: {
  club: LocalClub;
  onSave: (details: ClubDetails) => Promise<void>;
}) {
  const styles = useStyles();
  const [draft, setDraft] = useState<ClubDetailsDraft>(() =>
    clubDetailsDraft({
      name: club.name,
      region: club.region ?? '',
      overdueGraceMinutes: club.graceMinutes,
    }),
  );
  const [problems, setProblems] = useState<Partial<Record<ClubDetailsField, string>>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const edit = (field: ClubDetailsField) => (value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setFailed(false);
  };
  const save = async () => {
    const checked = checkClubDetails(draft);
    if (!checked.ok) {
      setProblems(checked.problems);
      return;
    }
    setProblems({});
    setBusy(true);
    try {
      await onSave(checked.details);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <Screen title={words.title} description={club.name}>
      <TextField
        label={words.name}
        value={draft.name}
        maxLength={CLUB_NAME_MAX}
        autoCapitalize="words"
        error={problems.name}
        onChangeText={edit('name')}
      />
      <TextField
        label={words.region}
        value={draft.region}
        autoCapitalize="characters"
        autoCorrect={false}
        description={words.regionHint}
        error={problems.region}
        onChangeText={edit('region')}
      />
      <TextField
        label={words.overdue}
        value={draft.overdueGraceMinutes}
        keyboardType="number-pad"
        description={words.overdueHint}
        error={problems.overdueGraceMinutes}
        onChangeText={edit('overdueGraceMinutes')}
        trailing={
          <Text style={styles.unit} importantForAccessibility="no" accessible={false}>
            {words.overdueAfter}
          </Text>
        }
      />
      <Button
        variant="default"
        size="lg"
        icon={Save}
        label={busy ? words.saving : words.save}
        loading={busy}
        disabled={busy}
        onPress={() => void save()}
      />
      {failed ? (
        <Alert variant="destructive" live>
          {words.notKept}
        </Alert>
      ) : null}
      <LocationSharing club={club} admin />
    </Screen>
  );
}

const useStyles = makeUiStyles((ui) => ({
  unit: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
