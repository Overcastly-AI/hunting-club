import { joinMeta, META_SEPARATOR, type SheetDetent } from '@huntclub/design';
import {
  POLICY_WIDENED_NOTICE,
  clockReadout,
  describeAge,
  positionAge,
  yourClubSees,
  ASK_FOR_A_HAND,
} from '@huntclub/shared';
import { Hand, LogOut, MapPin, MapPinned, Repeat2 } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { StandSquare } from '../../components/StandSquare';
import { HELP_AUDIENCE_TEXT, type Audience } from '../../domain/audience';
import { ASK_FOR_A_HAND_SHORT } from '../../safety/wording';
import { makeUiStyles, spacing, uiText, useUiTheme } from '../../theme';
import { Alert, Button, ListRow, ListRowIcon, ListSection } from '../../ui';
import { CHANGE_MODE } from '../../checkin/modes';
import type { ClubStand } from '../../checkin/placement';
import { OPEN_STAND, placeLabel } from '../labels';
import type { HunterOnMap, HunterPlace, ZoneOnlyHunter } from '../types';
import { LogHarvestRow } from '../../harvest/LogHarvestRow';
import { DetentSheet } from './DetentSheet';
import { OutNow, SHOW_ON_MAP_HINT } from './OutNowSection';

/** What the sheet says before you check in: nobody sees your location until you do. */
export const NOT_CHECKED_IN = 'Not checked in';
export const NOBODY_SEES_YOU = 'Nobody can see you yet';
export const NEAREST_STAND = 'Nearest stand';
export { OUT_NOW } from './OutNowSection';

/** The nearest open stand, and how far, for the half sheet. */
export type NearestStand = { stand: ClubStand; distance: string | null };

export type MapBottomSheetCommon = {
  mapTop: number;
  mapHeight: number;
  /** The map's safe area: where it starts at the left, and how wide it is. */
  mapLeft: number;
  mapWidth: number;
  /** The club's name (or Party): the full sheet's header, beside the collapse button. */
  title: string;
  detent: SheetDetent;
  onDetent: (detent: SheetDetent) => void;
  /** The peek's measured height and where a new one goes (DetentSheet's `useMeasuredPeek`). */
  measuredPeek: number;
  onMeasuredPeek: (px: number) => void;
  reduceMotion: boolean;
  /** Who Ask for a Hand pings: your party or your club. */
  audience: Audience;
  onAskForHand: () => void;
  onLogHarvest: () => void;
  /** Club: the nearest open stand; a tap shows it on the map. Stands are optional. */
  nearestStand: NearestStand | null;
  onShowStand: (stand: ClubStand) => void;
  /** Everyone out, for the half sheet; a tap on one shows them on the map. */
  hunters: readonly HunterOnMap[];
  /** Hunters sharing zone only: listed by where they are, never shown as a dot. */
  zoneOnly?: readonly ZoneOnlyHunter[];
  onShowHunter: (hunter: HunterOnMap) => void;
  now: number;
};

export type MapBottomSheetProps = MapBottomSheetCommon &
  (
    | {
        state: 'checkedIn';
        place: HunterPlace;
        checkedInAt: number;
        /** Sharing zone only: where the club sees us, in words ("Zone 3", "On the property"). */
        clubSees?: string;
        /** The club went back to Exact: it starts at our next check-in. */
        policyWidened?: boolean;
        onCheckOut: () => void;
        onChangeMode: () => void;
      }
    | { state: 'notCheckedIn'; onCheckIn: () => void }
  );

/**
 * The map's one bottom sheet (redesign spec 6.8). Peek: one row under the grabber, the status
 * (where you are and since when, or that nobody can see you yet), Ask for a Hand (a 48 outline
 * square, the gold hand over its word) and Check In or Check Out (the one primary). Half: Out now (with its
 * count; a tap on a hunter shows them on the map), the nearest stand and Log a harvest, divided by
 * hairlines; while checked in, Change mode first. Stands are optional: every state works at a spot or on the move. The sunset time is in
 * the top pill, not here.
 */
export function MapBottomSheet(props: MapBottomSheetProps) {
  const styles = useStyles();
  const checkedIn = props.state === 'checkedIn';
  const status = checkedIn
    ? checkedInStatus(props)
    : { title: NOT_CHECKED_IN, rest: NOBODY_SEES_YOU };
  return (
    <DetentSheet
      testID="map-chrome-sheet"
      surface="app"
      mapTop={props.mapTop}
      mapHeight={props.mapHeight}
      mapLeft={props.mapLeft}
      mapWidth={props.mapWidth}
      title={props.title}
      detent={props.detent}
      onDetent={props.onDetent}
      measuredPeek={props.measuredPeek}
      onMeasuredPeek={props.onMeasuredPeek}
      reduceMotion={props.reduceMotion}
      statusSpoken={`${status.title}. ${status.rest}`}
      status={
        <>
          <Text style={styles.statusTitle}>{status.title}</Text>
          <Text style={styles.statusRest}>{status.rest}</Text>
        </>
      }
      actions={<SheetActions {...props} />}
    >
      {checkedIn ? <CheckedInRows {...props} /> : null}
      <OutNow
        hunters={props.hunters}
        zoneOnly={props.zoneOnly ?? []}
        now={props.now}
        onPress={props.onShowHunter}
      />
      {props.nearestStand ? (
        <>
          <ListSection title={NEAREST_STAND} />
          <NearestStandRow nearest={props.nearestStand} onPress={props.onShowStand} />
        </>
      ) : null}
      <LogHarvestRow onPress={props.onLogHarvest} />
    </DetentSheet>
  );
}

/** Ask for a Hand, then Check In or Check Out (the one primary). */
function SheetActions(props: MapBottomSheetProps) {
  const styles = useStyles();
  return (
    <View style={styles.actions}>
      {/* A gold hand over its word, and who it pings. Never red, never worded like an emergency. */}
      <Button
        variant="outline"
        size="icon-action"
        icon={Hand}
        iconColor="warning"
        label={ASK_FOR_A_HAND_SHORT}
        spoken={ASK_FOR_A_HAND}
        accessibilityHint={HELP_AUDIENCE_TEXT[props.audience]}
        onPress={props.onAskForHand}
      />
      {props.state === 'checkedIn' ? (
        <Button size="action" icon={LogOut} label="Check Out" onPress={props.onCheckOut} />
      ) : (
        <Button size="action" icon={MapPin} label="Check In" onPress={props.onCheckIn} />
      )}
    </View>
  );
}

/** While checked in: where the club sees you (zone only), the club's notice, then Change mode. */
function CheckedInRows(props: Extract<MapBottomSheetProps, { state: 'checkedIn' }>) {
  return (
    <>
      {props.clubSees ? (
        <ListRow leading={<ListRowIcon icon={MapPinned} />} title={yourClubSees(props.clubSees)} />
      ) : null}
      {props.policyWidened ? <Alert variant="info">{POLICY_WIDENED_NOTICE}</Alert> : null}
      <ListRow
        leading={<ListRowIcon icon={Repeat2} />}
        title={CHANGE_MODE}
        chevron
        onPress={props.onChangeMode}
      />
    </>
  );
}

/** "At Ridge Stand" (or "On the move") over "Since 11:20 AM · 40 min ago". */
function checkedInStatus(p: Extract<MapBottomSheetProps, { state: 'checkedIn' }>) {
  const since = describeAge(positionAge(p.checkedInAt, p.now)).short;
  const where = placeLabel(p.place);
  return {
    title: p.place.kind === 'moving' ? where : `At ${where}`,
    rest: joinMeta([
      `Since ${clockReadout(p.checkedInAt).short}`,
      since === 'Just now' ? 'just now' : since,
    ]),
  };
}

/** The nearest stand's 32 px tile, its name, how far and that it is open: a tap shows it on the map. */
function NearestStandRow({
  nearest,
  onPress,
}: {
  nearest: NearestStand;
  onPress: (stand: ClubStand) => void;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  const { stand, distance } = nearest;
  return (
    <ListRow
      leading={<StandSquare type={stand.type} size={ui.control.avatar} />}
      title={stand.name}
      detail={
        <>
          {distance ? `${distance}${META_SEPARATOR}` : null}
          <Text style={styles.open}>{OPEN_STAND}</Text>
        </>
      }
      chevron
      accessibilityLabel={`${NEAREST_STAND}: ${stand.name}${distance ? `, ${distance} away` : ''}`}
      accessibilityHint={SHOW_ON_MAP_HINT}
      onPress={() => onPress(stand)}
    />
  );
}

const useStyles = makeUiStyles((ui) => ({
  statusTitle: { ...uiText('title'), color: ui.colors.foreground },
  statusRest: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  actions: { flexDirection: 'row', gap: spacing[2], alignItems: 'center' },
  open: { color: ui.colors.fresh },
}));
