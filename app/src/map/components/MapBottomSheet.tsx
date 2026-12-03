import { type SheetDetent } from '@huntclub/design';
import { clockReadout, describeAge, describeFreshness, positionAge } from '@huntclub/shared';
import { ClipboardList, Hand, LogOut, MapPin, Repeat2 } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { StandSquare } from '../../components/StandSquare';
import { HELP_AUDIENCE_TEXT, type Audience } from '../../domain/audience';
import { ASK_FOR_A_HAND } from '../../safety/wording';
import { makeUiStyles, spacing, tabularNums, uiText, useUiTheme } from '../../theme';
import { Badge, Button } from '../../ui';
import { ControlIcon } from '../../ui/icon';
import type { ClubStand } from '../../checkin/placement';
import { OPEN_STAND, placeLabel } from '../labels';
import type { HunterOnMap, HunterPlace } from '../types';
import { DetentSheet } from './DetentSheet';
import { HunterRing } from './HunterMarker';
import { SheetRow, SheetSection } from './SheetRow';

/** What the sheet says before you check in: nobody sees your location until you do. */
export const NOT_CHECKED_IN = 'Not checked in';
export const NOBODY_SEES_YOU = 'Nobody can see you yet';
export const OUT_NOW = 'Out now';
export const NEAREST_STAND = 'Nearest stand';
export const LOG_A_HARVEST = 'Log a harvest';
/** Your harvest log stays on this phone. */
export const HARVEST_PRIVATE = 'Private';

/** The nearest open stand, and how far, for the half sheet. */
export type NearestStand = { stand: ClubStand; distance: string | null };

type Common = {
  mapTop: number;
  mapHeight: number;
  /** The map's safe area: where it starts at the left, and how wide it is. */
  mapLeft: number;
  mapWidth: number;
  /** The club's name (or Party): the full sheet's header, beside the collapse button. */
  title: string;
  detent: SheetDetent;
  onDetent: (detent: SheetDetent) => void;
  reduceMotion: boolean;
  /** Who Ask for a Hand pings: your party or your club. */
  audience: Audience;
  onAskForHand: () => void;
  onLogHarvest: () => void;
  /** Club: the nearest open stand; a tap shows it on the map. Stands are optional. */
  nearestStand: NearestStand | null;
  onShowStand: (stand: ClubStand) => void;
  /** Everyone out, for the half sheet. */
  hunters: readonly HunterOnMap[];
  now: number;
};

export type MapBottomSheetProps = Common &
  (
    | {
        state: 'checkedIn';
        place: HunterPlace;
        checkedInAt: number;
        onCheckOut: () => void;
        onChangeSpot: () => void;
      }
    | { state: 'notCheckedIn'; onCheckIn: () => void }
  );

/**
 * The map's one bottom sheet (redesign spec 6.8). Peek: one row under the grabber, the status
 * (where you are and since when, or that nobody can see you yet), Ask for a Hand (a 48 outline
 * square, the gold hand) and Check In or Check Out (the one primary). Half: Out now (with its
 * count), the nearest stand and Log a harvest, divided by hairlines; while checked in, Change spot
 * first. Stands are optional: every state works at a spot or on the move. The sunset time is in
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
      reduceMotion={props.reduceMotion}
      statusSpoken={`${status.title}. ${status.rest}`}
      status={
        <>
          <Text style={styles.statusTitle}>{status.title}</Text>
          <Text style={styles.statusRest}>{status.rest}</Text>
        </>
      }
      actions={
        <View style={styles.actions}>
          {/* A gold hand, and who it pings. Never red, never worded like an emergency. */}
          <Button
            variant="outline"
            size="icon-action"
            icon={Hand}
            iconColor="warning"
            label={ASK_FOR_A_HAND}
            accessibilityHint={HELP_AUDIENCE_TEXT[props.audience]}
            onPress={props.onAskForHand}
          />
          {checkedIn ? (
            <Button size="action" icon={LogOut} label="Check Out" onPress={props.onCheckOut} />
          ) : (
            <Button size="action" icon={MapPin} label="Check In" onPress={props.onCheckIn} />
          )}
        </View>
      }
    >
      {checkedIn ? (
        <SheetRow
          leading={<RowIcon icon={Repeat2} />}
          title="Change spot"
          chevron
          onPress={props.onChangeSpot}
        />
      ) : null}
      <OutNow hunters={props.hunters} now={props.now} />
      {props.nearestStand ? (
        <>
          <SheetSection title={NEAREST_STAND} />
          <NearestStandRow nearest={props.nearestStand} onPress={props.onShowStand} />
        </>
      ) : null}
      <SheetRow
        leading={<RowIcon icon={ClipboardList} />}
        title={LOG_A_HARVEST}
        trailing={<Text style={styles.aside}>{HARVEST_PRIVATE}</Text>}
        accessibilityLabel={`${LOG_A_HARVEST}. ${HARVEST_PRIVATE}`}
        onPress={props.onLogHarvest}
      />
    </DetentSheet>
  );
}

/** "At Ridge Stand" (or "On the move") over "Since 11:20 AM · 40 min ago". */
function checkedInStatus(p: Extract<MapBottomSheetProps, { state: 'checkedIn' }>) {
  const since = describeAge(positionAge(p.checkedInAt, p.now)).short;
  const where = placeLabel(p.place);
  return {
    title: p.place.kind === 'moving' ? where : `At ${where}`,
    rest: `Since ${clockReadout(p.checkedInAt).short} · ${since === 'Just now' ? 'just now' : since}`,
  };
}

/** A row's 20 px icon, muted, where a tile would be. */
function RowIcon({ icon }: { icon: typeof Hand }) {
  const ui = useUiTheme();
  const styles = useStyles();
  return (
    <View style={styles.rowIcon}>
      <ControlIcon icon={icon} size={ui.control.icon} color={ui.colors['muted-foreground']!} />
    </View>
  );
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
    <SheetRow
      leading={<StandSquare type={stand.type} size={ui.control.avatar} />}
      title={stand.name}
      detail={
        <>
          {distance ? `${distance} · ` : null}
          <Text style={styles.open}>{OPEN_STAND}</Text>
        </>
      }
      chevron
      accessibilityLabel={`${NEAREST_STAND}: ${stand.name}${distance ? `, ${distance} away` : ''}`}
      accessibilityHint="Shows it on the map"
      onPress={() => onPress(stand)}
    />
  );
}

/** Everyone out, with their count: the freshness ring, their name, where, and how long ago heard. */
function OutNow({ hunters, now }: { hunters: readonly HunterOnMap[]; now: number }) {
  const styles = useStyles();
  return (
    <View>
      <SheetSection
        title={OUT_NOW}
        aside={<Badge size="count" variant="secondary" label={String(hunters.length)} />}
      />
      {hunters.length === 0 ? (
        <SheetRow title="Nobody else is checked in" />
      ) : (
        hunters.map((hunter) => {
          const heard = describeFreshness(hunter.heardAt, now);
          return (
            <SheetRow
              key={hunter.id}
              leading={<HunterRing hunter={hunter} now={now} />}
              title={hunter.displayName}
              detail={placeLabel(hunter.place)}
              trailing={
                <Text style={[styles.time, heard.freshness !== 'fresh' && styles.late]}>
                  {heard.short}
                </Text>
              }
              accessibilityLabel={`${hunter.displayName}, ${placeLabel(hunter.place)}, ${heard.spoken}`}
            />
          );
        })
      )}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  statusTitle: { ...uiText('title'), color: ui.colors.foreground },
  statusRest: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  actions: { flexDirection: 'row', gap: spacing[2], alignItems: 'center' },
  rowIcon: { width: ui.control.avatar, alignItems: 'center' },
  aside: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  open: { color: ui.colors.fresh },
  time: { ...uiText('small'), ...tabularNums, color: ui.colors['muted-foreground'] },
  late: { color: ui.colors.warning },
}));
