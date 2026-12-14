import { mapChrome, UI_BORDER_WIDTH } from '@huntclub/design';
import { OVERDUE_ALERT_LABEL, type ConditionsReadout, type Wording } from '@huntclub/shared';
import { AlarmClock, Sunset, TriangleAlert } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';

import type { PhoneWarning } from '../../permissions/phoneWarnings';
import { useAnnounce } from '../../components/announce';
import { makeUiStyles, spacing, uiText, useUiTheme } from '../../theme';
import { hitSlop } from '../../ui';
import { ControlIcon } from '../../ui/icon';
import { describeMeshStatus, type MeshStatusText } from '../meshStatus';
import type { MeshStatus } from '../types';
import { MeshDot } from './MeshDot';
import { MapPillCard } from './MapPillCard';

/** The pill's spoken hint. */
export const PILL_HINT = 'Shows sunrise, sunset, wind, temperature and the mesh';

const PILL = mapChrome.pill;

type Props = {
  /** The club's name, or "Party" for free users. */
  groupLabel: string;
  mesh: MeshStatus;
  now: number;
  /** The one next time (nextTimeReadout): "Sunset in 2h 14m", or "Overdue at 5:08 PM" while checked in. */
  next: Wording;
  readout: ConditionsReadout;
  /** "Updated 3 hr ago" once the forecast is old. */
  weatherUpdated?: Wording | null;
  /** While checked in: when the overdue alert goes out, if the phone knows. */
  overdueAt?: Wording | null;
  open: boolean;
  onToggle: () => void;
  onParty: () => void;
  /** With no radio connected, the mesh row's way to pair one. */
  onPairRadio: () => void;
  /**
   * Permissions or settings that stop texts or alerts reaching this phone (usePhoneWarnings):
   * a warning mark on the pill, and each in words with its fix on the card, under the mesh.
   */
  warnings?: readonly PhoneWarning[];
};

/**
 * The one top pill (redesign spec 6.8): 40 tall (its hit area 48), radius full, on the HUD
 * surface (the card at 92% with its edge): the mesh dot (fresh heard, stale quiet, muted with no
 * radio), the club or party, a divider and the one next time, the overdue time in `--warning`.
 * A quiet mesh turns the dot gold; there is no banner. A tap drops the card under it: sunrise,
 * sunset, wind and temperature, the overdue time, the mesh in words (with no radio, and Pair your
 * radio under it) and the Party link. Sunrise
 * and sunset only, never shooting hours.
 */
export function MapPill(props: Props) {
  const styles = useStyles();
  const ui = useUiTheme();
  const status = describeMeshStatus(props.mesh, props.now);
  const overdue = props.next.short.startsWith(OVERDUE_ALERT_LABEL);
  const timeInk = overdue ? ui.colors.warning : ui.colors.foreground;
  const warnings = props.warnings ?? [];
  useAnnounceTrouble(status, warnings);
  // Bluetooth refused: pairing is not the fix, its warning is.
  const offerPair = status.tone === 'none' && !warnings.some((w) => w.id === 'bluetooth');
  return (
    <View style={styles.column} pointerEvents="box-none">
      <Pressable
        testID="map-pill"
        accessibilityRole="button"
        accessibilityLabel={pillLabel(props, status, warnings)}
        accessibilityHint={PILL_HINT}
        accessibilityState={{ expanded: props.open }}
        onPress={props.onToggle}
        hitSlop={hitSlop(ui.control.pill)}
        style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
      >
        <MeshDot testID="mesh-dot" tone={status.tone} size={PILL.dot} />
        {warnings.length > 0 ? (
          <View testID="pill-warning">
            <ControlIcon icon={TriangleAlert} size={PILL.icon} color={ui.colors.warning} />
          </View>
        ) : null}
        {/* One line, cut with an ellipsis so the pill stays one 40 px row; the pill's spoken
            label says the whole name. */}
        <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
          {props.groupLabel}
        </Text>
        <View style={styles.divider} />
        <ControlIcon icon={overdue ? AlarmClock : Sunset} size={PILL.icon} color={timeInk} />
        <Text style={[styles.next, { color: timeInk }]}>{props.next.short}</Text>
      </Pressable>
      {props.open ? (
        <MapPillCard {...props} status={status} offerPair={offerPair} warnings={warnings} />
      ) : null}
    </View>
  );
}

/** The pill's spoken label: the club or party, the next time, the mesh and each phone warning. */
function pillLabel(
  { groupLabel, next }: Pick<Props, 'groupLabel' | 'next'>,
  status: MeshStatusText,
  warnings: readonly PhoneWarning[],
): string {
  return [groupLabel, next.spoken, status.text, ...warnings.map((w) => w.title)].join('. ');
}

/**
 * Reads out, on iOS and Android alike, that the mesh went quiet or something stops texts reaching
 * this phone: once when it happens, not each minute the pill's times move on (the pill is no live
 * region, which would read its whole label again at every change).
 */
function useAnnounceTrouble(status: MeshStatusText, warnings: readonly PhoneWarning[]) {
  const quiet = status.tone === 'quiet';
  const trouble = quiet || warnings.length > 0;
  const words = [quiet ? status.text : undefined, ...warnings.map((w) => w.title)];
  useAnnounce(trouble ? words.filter(Boolean).join('. ') : undefined, {
    withoutLiveRegion: true,
    once: trouble ? [status.tone, ...warnings.map((w) => w.id)].join(' ') : undefined,
  });
}

const useStyles = makeUiStyles((ui) => ({
  column: { alignItems: 'flex-start', gap: spacing[3] },
  pill: {
    minHeight: ui.control.pill,
    // The name gives way (one line, ellipsised at nameMax) so the pill stays one row within 300.
    maxWidth: PILL.maxWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: PILL.padding.touch,
    borderRadius: ui.radius.full,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors['hud-border'],
    backgroundColor: ui.colors.hud,
    boxShadow: ui.effects['ui-shadow-lg'],
  },
  pressed: { backgroundColor: ui.colors.accent },
  name: { ...uiText('pill'), color: ui.colors.foreground, flexShrink: 1, maxWidth: PILL.nameMax },
  divider: { width: UI_BORDER_WIDTH, height: PILL.divider, backgroundColor: ui.colors.border },
  next: { ...uiText('pill'), flexShrink: 0 },
}));
