import { UI_BORDER_WIDTH } from '@huntclub/design';
import { CORE_CONFIG } from '@huntclub/core';
import { CheckInMode, type LatLon } from '@huntclub/mesh';
import {
  SHOW_EXACT_LOCATION,
  ZONE_ONLY_CHECK_IN_NOTE,
  ZONE_TAKEN_REASON,
  hereNow,
  messageHunter,
  zoneTakenDetail,
  zoneTakenTitle,
} from '@huntclub/shared';
import {
  Footprints,
  MapPin,
  MessageSquare,
  Pentagon,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { STAND_ICON_COMPONENTS } from '../components/icons';
import { SlideToConfirm } from '../components/SlideToConfirm';
import { useNow } from '../hooks/useNow';
import { useClubMapBehind, useClubOrNull } from '../club/ClubProvider';
import { clubCopy } from '../club/copy';
import { MapStrip } from '../map/components/MapStrip';
import { placeLabel } from '../map/labels';
import { placeOf } from '../map/place';
import type { HunterPlace } from '../map/types';
import { ensureLocationPermission } from '../permissions/location';
import { radioCopy } from '../radio/copy';
import { NeedsRadio } from '../radio/ui/NeedsRadio';
import { makeUiStyles, sizes, spacing, uiText } from '../theme';
import {
  useCheckInActions,
  useCheckInState,
  useClubStands,
  useHeardCheckIns,
  useLocationSharing,
} from './CheckInRadio';
import { SLIDE_TO_CHECK_OUT } from './CheckOutSheet';
import { CHANGE_MODE, checkInChoices } from './modes';
import { overdueNote } from './overdueNote';
import {
  clubPlaceNames,
  draftOf,
  isNewPlacement,
  occupiedZones,
  placementFrom,
  takenZone,
  zoneHere,
  type CheckInDraft,
  type TakenZone,
} from './placement';
import { SendStatusText } from './SendStatusText';
import { ModeTile } from './ModeTile';
import { STANDS_NEAREST_FIRST, StandList } from './StandList';
import {
  Alert,
  Button,
  KEYBOARD_SCROLL_PROPS,
  ListRow,
  ListSection,
  RadioGroup,
  RadioGroupItem,
  Switch,
  TextField,
} from '../ui';

/** The title over the modes, before you check in. */
export const WHERE_ARE_YOU_HUNTING = 'Where are you hunting?';

/** Each mode's icon: a ladder stand, a zone's outline, a pin, footprints. */
export const MODE_ICONS: Record<CheckInMode, LucideIcon> = {
  [CheckInMode.Stand]: STAND_ICON_COMPONENTS.LadderStand,
  [CheckInMode.Zone]: Pentagon,
  [CheckInMode.Spot]: MapPin,
  [CheckInMode.Moving]: Footprints,
};

/** Modes that need to know where you are before the slider is ready (or to sort stands, or to
 * suggest the zone you are in). */
const LOCATES: readonly CheckInMode[] = [CheckInMode.Spot, CheckInMode.Stand, CheckInMode.Zone];

/**
 * "Slide to check in at Oak Ridge" once a place is picked, else "Slide to check in";
 * "Slide to change mode" while checked in.
 */
export function slideLabel(changing: boolean, place: string | null): string {
  if (changing) return `Slide to ${CHANGE_MODE.toLowerCase()}`;
  return place ? `Slide to check in at ${place}` : 'Slide to check in';
}

/** Over the place while checked in. */
export const CHECKED_IN = 'Checked in';
/** The title while checked in at a spot or on the move. */
export const NOT_AT_A_STAND = 'Not at a stand';

/**
 * The header while checked in: the stand's (or zone's) real name; at a spot or on the move,
 * "Not at a stand" over the spot's name or On the move.
 */
export function checkedInHeading(place: HunterPlace): { title: string; detail: string | null } {
  return place.kind === 'stand' || place.kind === 'zone'
    ? { title: placeLabel(place), detail: null }
    : { title: NOT_AT_A_STAND, detail: placeLabel(place) };
}

/** The way back to the map from Check In. */
export const BACK_TO_MAP = 'Back to the map';

/**
 * Check In (docs/DESIGN.md, Check In), opened from the map's sheet: a peek of the map, then
 * where you are hunting (at a stand, in a zone, right here or on the move), the club's stands
 * nearest first, when an overdue alert would go out, and the slider. Stands are optional: every
 * mode works without one. `onCheckedIn` runs after a check-in is sent (not a change of mode),
 * e.g. for the name prompt; `onClose` goes back to the map.
 */
export function CheckInScreen({
  onCheckedIn,
  onClose,
  onMessage,
}: {
  onCheckedIn?: () => void;
  onClose?: () => void;
  /** Opens a direct message to this hunter (Message Dale B., beside an occupied zone). */
  onMessage?: (node: number) => void;
} = {}) {
  const styles = useStyles();
  // The panel runs under the home indicator or navigation bar; its last control scrolls clear of it.
  const { bottom } = useSafeAreaInsets();
  const { radio, current } = useCheckInState();
  const now = useNow();
  const { checkIn, checkOut, status } = useCheckInActions(radio);
  const club = radio?.audience === 'club' ? radio.club : undefined;
  // Who is in each stand now, as heard over the mesh: a taken stand shows who and can't be picked.
  const clubStands = useClubStands(radio);
  // Under Zone only, a zone with a hunter sharing zone only in it is taken, as a stand is: its
  // stands and the zone itself can't be picked, nor a spot in it (owner rule 2026-12-08).
  const heard = useHeardCheckIns(radio);
  const me = club?.me?.();
  const occupied = occupiedZones(heard, me);
  // Another phone changed the club's stands or zones and this phone hasn't synced them yet.
  const mapBehind = useClubMapBehind();
  const sharing = useLocationSharing(radio);
  const clubState = useClubOrNull();
  const radioClubId = clubState?.radioClub?.clubId;
  const choices = checkInChoices(!!club);
  // Opens on where you are checked in now, so nothing reads as a change until you pick one.
  const [draft, setDraft] = useState<CheckInDraft>(() =>
    current ? draftOf(current.placement) : { mode: choices[0]!.mode },
  );
  const [locating, setLocating] = useState(false);
  const [pin, setPin] = useState<LatLon | undefined>();

  const placed = placementFrom({ ...draft, pin });
  const taken = club ? takenZone({ ...draft, pin }, club, heard, club.nameOf, me) : undefined;
  // A place in an occupied zone is refused as a taken stand is: the slide waits.
  const result: typeof placed =
    placed.ok && taken ? { ok: false, missing: ZONE_TAKEN_REASON } : placed;
  const changing = current !== null;
  // Checked in: one slide at a time. Change mode once a different, complete check-in is picked;
  // else Check out.
  const offerChange =
    current !== null && result.ok && isNewPlacement(result.placement, current.placement);
  const chosen = choices.find((choice) => choice.mode === draft.mode);
  const names = clubPlaceNames(club);
  const heading = current ? checkedInHeading(placeOf(current.placement, names)) : null;
  // "Pick a stand" sits in the stand list's header, not under the slide.
  const standHint =
    club && draft.mode === CheckInMode.Stand && !placed.ok ? placed.missing : undefined;

  /** In a zone picks the zone you are standing in, when we know, until you pick another. */
  const suggestZone = (here: LatLon | undefined) => {
    const zoneId = club ? zoneHere(club.zones, here) : undefined;
    // An occupied zone is never picked for you (it can't be picked at all).
    if (zoneId === undefined || occupied.has(zoneId)) return;
    setDraft((d) => (d.mode === CheckInMode.Zone && d.zoneId === undefined ? { ...d, zoneId } : d));
  };
  const choose = async (mode: CheckInMode) => {
    setDraft((d) => ({ ...d, mode }));
    let here = pin;
    if (LOCATES.includes(mode) && !pin) {
      setLocating(true);
      // A pin: precise location, and only a fresh, close fix (never an old cached one).
      here = (await ensureLocationPermission({ forPin: true })) ?? undefined;
      setPin(here);
      setLocating(false);
    }
    suggestZone(here);
  };

  const missing = !result.ok ? (locating ? 'Getting your location…' : result.missing) : undefined;
  const picked = result.ok && draft.mode !== CheckInMode.Moving ? result.placement : null;
  const pickedName =
    picked?.mode === CheckInMode.Stand
      ? names.stand?.(picked.standId)
      : picked?.mode === CheckInMode.Zone
        ? names.zone?.(picked.zoneId)
        : undefined;
  const note = overdueNote(
    current?.checkedInAt ?? now,
    pin,
    radio?.graceMinutes ?? CORE_CONFIG.overdue.graceMinutes,
    radio?.audience ?? 'party',
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView
        {...KEYBOARD_SCROLL_PROPS}
        testID="check-in-scroll"
        contentContainerStyle={styles.scroll}
      >
        <MapStrip height={sizes.checkInMapPeek} />
        <View
          testID="check-in-panel"
          style={[styles.panel, { paddingBottom: PANEL_BOTTOM + bottom }]}
        >
          <View style={styles.head}>
            {heading ? (
              <View accessible accessibilityRole="header" style={styles.headText}>
                <Text style={styles.overline}>{CHECKED_IN}</Text>
                <Text style={styles.title}>{heading.title}</Text>
                {heading.detail ? <Text style={styles.overline}>{heading.detail}</Text> : null}
              </View>
            ) : (
              <Text accessibilityRole="header" style={[styles.title, styles.headText]}>
                {WHERE_ARE_YOU_HUNTING}
              </Text>
            )}
            {onClose ? (
              <Button variant="ghost" size="icon" icon={X} label={BACK_TO_MAP} onPress={onClose} />
            ) : null}
          </View>
          {changing ? <ListSection title={CHANGE_MODE} /> : null}

          <View accessibilityRole="radiogroup" style={styles.modes}>
            {choices.map((choice) => (
              <View key={choice.mode} style={styles.mode}>
                <ModeTile
                  icon={MODE_ICONS[choice.mode]}
                  label={choice.label}
                  detail={choice.detail}
                  selected={draft.mode === choice.mode}
                  onPress={() => void choose(choice.mode)}
                />
              </View>
            ))}
          </View>
          {chosen ? <Text style={styles.modeDetail}>{chosen.detail}</Text> : null}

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
          ) : null}

          {club && draft.mode === CheckInMode.Zone ? (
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
          ) : null}

          {taken ? <ZoneTaken taken={taken} {...(onMessage ? { onMessage } : {})} /> : null}

          <OverdueLine text={note.text} time={note.time} />

          {sharing?.policy === 'zone' ? (
            <ZoneOnlySharing
              showExact={sharing.showExact}
              {...(clubState && radioClubId
                ? { onShowExact: (on: boolean) => void clubState.setShowExact(radioClubId, on) }
                : {})}
            />
          ) : null}

          {/* No radio: the way to pair one stands in for the slide. Keyed apart, so a finished
              slide never carries over to the other action. */}
          {!radio ? (
            <NeedsRadio reason={radioCopy.needsRadio.checkIn} />
          ) : !current || offerChange ? (
            <SlideToConfirm
              key="checkIn"
              label={slideLabel(changing, pickedName ?? null)}
              onConfirm={() => {
                if (!result.ok) return;
                checkIn(result.placement);
                if (!changing) onCheckedIn?.();
              }}
              disabled={!!missing}
              disabledReason={missing === standHint ? undefined : missing}
            />
          ) : (
            <SlideToConfirm
              key="checkOut"
              label={SLIDE_TO_CHECK_OUT}
              onConfirm={() => void checkOut()}
            />
          )}
          <SendStatusText status={status} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * Under Zone only, above the slide: what the club sees ("which zone you're in, not your spot")
 * and the hunter's own Show my exact location (saved on this phone, works offline).
 */
function ZoneOnlySharing({
  showExact,
  onShowExact,
}: {
  showExact: boolean;
  onShowExact?: (on: boolean) => void;
}) {
  const styles = useStyles();
  return (
    <View>
      {showExact ? null : <Text style={styles.note}>{ZONE_ONLY_CHECK_IN_NOTE}</Text>}
      {onShowExact ? (
        <ListRow
          title={SHOW_EXACT_LOCATION}
          action={
            <Switch
              checked={showExact}
              onCheckedChange={onShowExact}
              accessibilityLabel={SHOW_EXACT_LOCATION}
            />
          }
        />
      ) : null}
    </View>
  );
}

/**
 * Where Check In would put you is in an occupied zone (Zone only): refused, as a taken stand is,
 * with who is there and Message for each, to sort it out with them (a direct message).
 */
export function ZoneTaken({
  taken,
  onMessage,
}: {
  taken: TakenZone;
  onMessage?: (node: number) => void;
}) {
  const styles = useStyles();
  const names = taken.hunters.map((h) => h.name);
  return (
    <Alert
      icon={Pentagon}
      title={zoneTakenTitle(taken.name)}
      action={
        onMessage ? (
          <View style={styles.messages}>
            {taken.hunters.map((hunter) => (
              <Button
                key={hunter.node}
                variant="outline"
                icon={MessageSquare}
                label={messageHunter(hunter.name)}
                onPress={() => onMessage(hunter.node)}
              />
            ))}
          </View>
        ) : undefined
      }
    >
      {zoneTakenDetail(names)}
    </Alert>
  );
}

/** The overdue line, its clock time in ink. */
function OverdueLine({ text, time }: { text: string; time: string | null }) {
  const styles = useStyles();
  const [before, after] = time ? text.split(time) : [text, undefined];
  return (
    <Text style={styles.note}>
      {before}
      {time ? <Text style={styles.noteTime}>{time}</Text> : null}
      {after ?? null}
    </Text>
  );
}

/** Space under the panel's last control, above the bottom safe-area inset. */
export const PANEL_BOTTOM = spacing.md;

const useStyles = makeUiStyles((ui) => ({
  safe: { flex: 1, backgroundColor: ui.colors.background },
  scroll: { flexGrow: 1 },
  // The panel rises over the peek of map like a sheet.
  panel: {
    flexGrow: 1,
    marginTop: -spacing.md,
    backgroundColor: ui.colors.card,
    borderTopLeftRadius: ui.radius.xl,
    borderTopRightRadius: ui.radius.xl,
    paddingHorizontal: spacing.sm + spacing.xs,
    paddingTop: spacing.md,
    gap: spacing.sm + spacing.xs,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  headText: { flex: 1 },
  overline: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  title: { ...uiText('sheetTitle'), color: ui.colors.foreground },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  // Two modes to a row.
  mode: { flexGrow: 1, flexBasis: '40%' },
  modeDetail: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  note: {
    ...uiText('body'),
    color: ui.colors['muted-foreground'],
    paddingTop: spacing.sm + spacing.xs / 2,
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
  noteTime: { ...uiText('label'), color: ui.colors.foreground },
  hint: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  messages: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
}));
