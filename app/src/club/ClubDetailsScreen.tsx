import {
  CLUB_NAME_MAX,
  CLUB_SETTINGS,
  checkClubDetails,
  clubDetailsDraft,
  LORA_REGIONS,
  loraRegion,
  loraRegionLabel,
  propertyRegion,
  type LoraRegion,
  type ClubDetails,
  type ClubDetailsDraft,
  type ClubDetailsField,
} from '@huntclub/shared';
import { Save } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { Screen } from '../components/Screen';
import { makeUiStyles, uiText } from '../theme';
import {
  Alert,
  Button,
  ListGroup,
  ListGroupBody,
  ListRow,
  RadioGroup,
  RadioGroupItem,
  TextField,
} from '../ui';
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
  const { clubs, saveClubDetails, loadPlan } = useClub();
  const club = clubs.find((c) => c.id === clubId);
  // Where the club's property line is (on this phone, offline): the region the picker offers.
  const [near, setNear] = useState<LoraRegion | null>(null);
  useEffect(() => {
    let live = true;
    loadPlan(clubId)
      .then((plan) => live && setNear(propertyRegion(plan.properties[0]?.boundary)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [clubId, loadPlan]);
  if (!club || club.role !== 'admin') return <Screen title={words.title} />;
  return (
    <ClubDetailsForm
      key={club.id}
      club={club}
      near={near}
      onSave={async (details) => {
        await saveClubDetails(club.id, details);
        onDone();
      }}
    />
  );
}

function ClubDetailsForm({
  club,
  near,
  onSave,
}: {
  club: LocalClub;
  near: LoraRegion | null;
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
      <RegionPicker
        value={draft.region}
        near={near}
        error={problems.region}
        onChange={edit('region')}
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

/**
 * The radio region (UI Director, 2026-12-11), as the web's Club settings: in plain words, the
 * code small under it, never typed. One row says the region; Change opens the list. Where the
 * property line is elsewhere, that region is offered with a row of its own.
 */
function RegionPicker({
  value,
  near,
  error,
  onChange,
}: {
  value: string;
  near: LoraRegion | null;
  error: string | undefined;
  onChange: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const region = loraRegion(value);
  const label = region ? loraRegionLabel(region) : value;
  return (
    <ListGroup title={words.region}>
      <ListRow
        title={label}
        detail={`${words.regionCode(value)}. ${words.regionHint}`}
        chevron
        onPress={() => setOpen((o) => !o)}
        accessibilityLabel={`${words.region}: ${label}`}
        accessibilityHint={words.regionHint}
      />
      {near && near.code !== value ? (
        <ListRow
          title={words.useRegion(near.place)}
          detail={words.regionAway(loraRegionLabel(near))}
          onPress={() => onChange(near.code)}
        />
      ) : null}
      {open ? (
        <RegionList
          value={value}
          onChange={(code) => {
            onChange(code);
            setOpen(false);
          }}
        />
      ) : null}
      {error ? (
        <ListGroupBody>
          <Alert variant="destructive" live>
            {error}
          </Alert>
        </ListGroupBody>
      ) : null}
    </ListGroup>
  );
}

/** Every region the club's radios may use, in plain words, the radio code small under each. */
function RegionList({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  return (
    <ListGroupBody>
      <RadioGroup value={value} onValueChange={onChange}>
        {LORA_REGIONS.map((r) => (
          <RadioGroupItem
            key={r.code}
            value={r.code}
            label={loraRegionLabel(r)}
            detail={words.regionCode(r.code)}
          />
        ))}
      </RadioGroup>
    </ListGroupBody>
  );
}

const useStyles = makeUiStyles((ui) => ({
  unit: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
