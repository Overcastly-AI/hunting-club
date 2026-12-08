import { mapChrome, type UiColorName } from '@huntclub/design';
import { describeFreshness, type Freshness, type FreshnessThresholds } from '@huntclub/shared';
import { Text, View } from 'react-native';

import { makeUiStyles, opacity, uiText, useTextScale, useUiTheme } from '../../theme';
import { hunterAccessibilityLabel } from '../labels';
import type { LabelSide } from '../mapLabels';
import type { HunterOnMap } from '../types';
import { MapLabel } from './MapLabel';
import { MarkerHitArea, labelFromBox } from './MarkerHitArea';

const { hunter: HUNTER } = mapChrome.markers;

type Props = {
  hunter: HunterOnMap;
  now: number;
  /** Just the ring and initials, no label (the chat's strip of map; a hunter under the sheet). */
  compact?: boolean;
  /** Which side of the ring the label goes (`placeHunterLabels`): the right by default. */
  labelSide?: LabelSide;
};

/**
 * The freshness ring (docs/DESIGN.md "A ring that tells the truth"): solid green when the
 * radio was heard just now, broken gold when it was not, and a faded grey ring with a faded
 * circle for an old, last known position. An old position is never drawn as a live one.
 */
export const FRESHNESS_RING: Record<
  Freshness,
  { color: UiColorName; borderStyle: 'solid' | 'dashed'; opacity: number }
> = {
  fresh: { color: 'fresh', borderStyle: 'solid', opacity: 1 },
  stale: { color: 'stale', borderStyle: 'dashed', opacity: 1 },
  faded: { color: 'muted-foreground', borderStyle: 'solid', opacity: opacity.faded },
};

/**
 * A hunter's initials (13/600) in a 32 px circle on `--card`, ringed 2 px by their freshness
 * (redesign spec 3, HunterMarker): on the map, and as the avatar of their row in the sheet.
 */
export function HunterRing({
  hunter,
  now,
  thresholds,
}: {
  hunter: Pick<HunterOnMap, 'heardAt' | 'initials'>;
  now: number;
  /** A zone's freshness for a hunter sharing zone only (ZONE_FRESHNESS_THRESHOLDS_MS). */
  thresholds?: FreshnessThresholds;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  const { maxMultiplier } = useTextScale();
  const ring =
    FRESHNESS_RING[describeFreshness(hunter.heardAt, now, undefined, thresholds).freshness];
  return (
    <View
      testID="freshness-ring"
      style={[
        styles.circle,
        styles[ring.borderStyle],
        { borderColor: ui.colors[ring.color], opacity: ring.opacity },
      ]}
    >
      <Text maxFontSizeMultiplier={maxMultiplier} style={styles.initials}>
        {hunter.initials}
      </Text>
    </View>
  );
}

/**
 * Another hunter on the map: the ring in a box padded to 48 px, and beside it, with no box, their
 * name over how long ago their radio was heard. Only the circle fades: the label keeps full
 * contrast, and its age says how old.
 */
export function HunterMarker({ hunter, now, compact, labelSide = 'right' }: Props) {
  const styles = useStyles();
  const left = labelSide === 'left';
  return (
    <View
      accessible
      accessibilityLabel={hunterAccessibilityLabel(hunter, now)}
      style={[styles.row, left && styles.reversed]}
    >
      <MarkerHitArea testID="hunter-hit-area">
        <HunterRing hunter={hunter} now={now} />
      </MarkerHitArea>
      {compact ? null : (
        <MapLabel
          testID="hunter-label"
          text={hunter.displayName}
          detail={describeFreshness(hunter.heardAt, now).short}
          style={left ? styles.labelLeft : styles.labelRight}
        />
      )}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  row: { flexDirection: 'row', alignItems: 'center' },
  // A minimum, not a fixed size: at the largest text sizes the initials grow and the circle with them.
  circle: {
    minWidth: HUNTER.size,
    minHeight: HUNTER.size,
    borderRadius: ui.radius.full,
    borderWidth: HUNTER.ring,
    backgroundColor: ui.colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: ui.effects['ui-shadow-lg'],
  },
  solid: { borderStyle: 'solid' },
  dashed: { borderStyle: 'dashed' },
  initials: { ...uiText('initials'), color: ui.colors.foreground },
  reversed: { flexDirection: 'row-reverse' },
  labelRight: { marginLeft: labelFromBox(HUNTER.size) },
  labelLeft: { marginRight: labelFromBox(HUNTER.size) },
}));
