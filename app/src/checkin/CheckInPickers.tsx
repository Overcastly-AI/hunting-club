import { CheckInMode } from '@huntclub/mesh';
import { hereNow } from '@huntclub/shared';
import { Footprints, MapPin, Pentagon, type LucideIcon } from 'lucide-react-native';
import type { Dispatch, SetStateAction } from 'react';
import { Text, View } from 'react-native';

import { clubCopy } from '../club/copy';
import { STAND_ICON_COMPONENTS } from '../components/icons';
import { makeUiStyles, spacing, uiText } from '../theme';
import { Alert, ListSection, RadioGroup, RadioGroupItem, TextField } from '../ui';
import type { CheckInRadio } from './CheckInRadio';
import type { CheckInChoice } from './modes';
import { ModeTile } from './ModeTile';
import type { CheckInDraft, ClubStand } from './placement';
import { STANDS_NEAREST_FIRST, StandList } from './StandList';

/** Each mode's icon: a ladder stand, a zone's outline, a pin, footprints. */
export const MODE_ICONS: Record<CheckInMode, LucideIcon> = {
  [CheckInMode.Stand]: STAND_ICON_COMPONENTS.LadderStand,
  [CheckInMode.Zone]: Pentagon,
  [CheckInMode.Spot]: MapPin,
  [CheckInMode.Moving]: Footprints,
};

type ClubCheckIn = NonNullable<CheckInRadio['club']>;
type SetDraft = Dispatch<SetStateAction<CheckInDraft>>;

/** The modes, two to a row, with the picked one's detail under them. */
export function ModePicker({
  choices,
  mode,
  onChoose,
}: {
  choices: readonly CheckInChoice[];
  mode: CheckInMode;
  onChoose: (mode: CheckInMode) => void;
}) {
  const styles = useStyles();
  const chosen = choices.find((choice) => choice.mode === mode);
  return (
    <>
      <View accessibilityRole="radiogroup" style={styles.modes}>
        {choices.map((choice) => (
          <View key={choice.mode} style={styles.mode}>
            <ModeTile
              icon={MODE_ICONS[choice.mode]}
              label={choice.label}
              detail={choice.detail}
              selected={mode === choice.mode}
              onPress={() => onChoose(choice.mode)}
            />
          </View>
        ))}
      </View>
      {chosen ? <Text style={styles.modeDetail}>{chosen.detail}</Text> : null}
    </>
  );
}

/**
 * Where in the mode picked: a spot's name; in a club, the stands nearest first or the zones (taken
 * ones can't be picked), with a note when this phone's map of the club is behind.
 */
export function PlacePicker({
  club,
  mapBehind,
  occupied,
  ...standProps
}: Omit<StandPickerProps, 'club'> & {
  club: ClubCheckIn | undefined;
  mapBehind: boolean;
  /** The occupied zones (occupiedZones): who is in each, by node. */
  occupied: ReadonlyMap<number, number[]>;
}) {
  const { draft, setDraft } = standProps;
  return (
    <>
      {draft.mode === CheckInMode.Spot ? (
        <TextField
          label="Name this spot (optional)"
          value={draft.spotName ?? ''}
          onChangeText={(spotName) => setDraft((d) => ({ ...d, spotName }))}
          maxLength={24}
        />
      ) : null}

      {club &&
      mapBehind &&
      (draft.mode === CheckInMode.Stand || draft.mode === CheckInMode.Zone) ? (
        <Alert variant="info">{clubCopy.section.mapBehind}</Alert>
      ) : null}

      {club && draft.mode === CheckInMode.Stand ? (
        <StandPicker club={club} {...standProps} />
      ) : null}

      {club && draft.mode === CheckInMode.Zone ? (
        <ZonePicker club={club} draft={draft} setDraft={setDraft} occupied={occupied} />
      ) : null}
    </>
  );
}

type StandPickerProps = {
  club: ClubCheckIn;
  draft: CheckInDraft;
  setDraft: SetDraft;
  /** The club's stands with who is in them (useClubStands); the club's list until heard. */
  clubStands: readonly ClubStand[] | undefined;
  pin: CheckInDraft['pin'];
  /** What the stand pick still needs ("Pick a stand"), in the list's header. */
  standHint: string | undefined;
};

function StandPicker({ club, draft, setDraft, clubStands, pin, standHint }: StandPickerProps) {
  const styles = useStyles();
  return (
    <View>
      <ListSection
        title={STANDS_NEAREST_FIRST}
        aside={standHint ? <Text style={styles.hint}>{standHint}</Text> : null}
      />
      <StandList
        stands={clubStands ?? club.stands}
        here={pin}
        chosen={draft.standId}
        onChoose={(standId) => setDraft((d) => ({ ...d, standId }))}
      />
    </View>
  );
}

function ZonePicker({
  club,
  draft,
  setDraft,
  occupied,
}: {
  club: ClubCheckIn;
  draft: CheckInDraft;
  setDraft: SetDraft;
  occupied: ReadonlyMap<number, number[]>;
}) {
  return (
    <RadioGroup
      value={draft.zoneId}
      onValueChange={(zoneId) => setDraft((d) => ({ ...d, zoneId }))}
    >
      {club.zones.map((zone) => {
        const inside = occupied.get(zone.meshId);
        return (
          <RadioGroupItem
            key={zone.meshId}
            value={zone.meshId}
            label={zone.name}
            {...(inside ? { detail: hereNow(inside.map(club.nameOf)) } : {})}
            disabled={!!inside}
          />
        );
      })}
    </RadioGroup>
  );
}

const useStyles = makeUiStyles((ui) => ({
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  // Two modes to a row.
  mode: { flexGrow: 1, flexBasis: '40%' },
  modeDetail: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  hint: { ...uiText('small'), color: ui.colors['muted-foreground'] },
}));
