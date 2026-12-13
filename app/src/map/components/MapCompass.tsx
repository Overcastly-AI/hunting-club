import { mapChrome, UI_BORDER_WIDTH } from '@huntclub/design';
import { Animated, Pressable, Text } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { makeUiStyles, uiText, useUiTheme } from '../../theme';
import { hitSlop } from '../../ui';
import { compassWord } from '../geo';
import { GROUP_CELL, GROUP_WIDTH, groupSurface } from './MapControls';

/** The compass's words: its spoken name, what a tap does, and which way the map faces. */
export const COMPASS_WORDS = {
  label: 'Compass',
  hint: 'Turns the map north up and flat',
  /** "Facing north", or "Facing northeast, 40 degrees" while the map is turned. */
  facing: (bearing: number) => {
    if (!isRotated(bearing)) return 'Facing north';
    const deg = Math.round(((bearing % 360) + 360) % 360);
    return `Facing ${compassWord(bearing)}, ${deg} degrees`;
  },
  /** The letter on the dial (a mark: the spoken value says which way the map faces). */
  north: 'N',
} as const;

/** The map counts as turned once its bearing is this many degrees off north. */
const ROTATED_DEG = 0.5;

/** Whether the map is turned away from north up. */
export const isRotated = (bearing: number) => {
  const off = ((bearing % 360) + 360) % 360;
  return Math.min(off, 360 - off) >= ROTATED_DEG;
};

/** The compass's height: one group cell inside the group's edge. */
export const COMPASS_HEIGHT = GROUP_CELL.height + 2 * UI_BORDER_WIDTH;

/** The dial inside the cell's edge: it turns about its middle. A square: it has no name under it. */
export const COMPASS_DIAL = {
  width: mapChrome.iconGroup.cell,
  height: GROUP_CELL.height,
} as const;

/** The compass's width: its square dial inside the group's edge (narrower than the named cells). */
export const COMPASS_WIDTH = COMPASS_DIAL.width + 2 * UI_BORDER_WIDTH;

/** How far in from the group's right edge the compass sits, so it is centred under the group. */
export const COMPASS_INSET = (GROUP_WIDTH - COMPASS_WIDTH) / 2;

/** How far from the dial's middle it may draw: half its width, so no bearing clips it. */
export const COMPASS_REACH = COMPASS_DIAL.width / 2;

const { letter, needle } = mapChrome.compass;
const NORTH_TEXT = uiText('mapLabel');

/**
 * The needle's two halves, in the dial's own px: north from its tip to the waist, south from the
 * waist to its tip. South is an open outline of its two edges, drawn half its stroke inside the
 * needle's edge from the waist's corners, so the two halves make one diamond.
 */
export function compassNeedle(cx: number, cy: number) {
  const north = cy + needle.tip;
  const waist = north + needle.length / 2;
  const south = north + needle.length;
  const [l, r] = [cx - needle.width / 2, cx + needle.width / 2];
  const inset = needle.outline / 2;
  return {
    north: `M ${cx} ${north} L ${r} ${waist} L ${l} ${waist} Z`,
    south: `M ${l + inset} ${waist} L ${cx} ${south - inset * 2} L ${r - inset} ${waist}`,
  };
}

/** A rotation for a bearing: the dial turns the other way to the map, so N stays on north. */
const dialTurn = (bearing: number) => `${-bearing}deg`;

type Props = {
  /** The map's settled bearing (each move's end): what the compass says to a screen reader. */
  bearing: number;
  /**
   * The bearing while the map is still turning (`onRegionIsChanging`), so the dial follows the
   * fingers without re-rendering the map. Unset, the dial follows `bearing`.
   */
  live?: Animated.Value;
  onPress: () => void;
};

/**
 * The map's compass: one more cell of the icon group under it (its size, surface, edge and
 * shadow), always shown. A field compass's needle, its north half in the north arrow's red and its
 * south half muted, under an Archivo N, turns with the map so they point to true north; a tap
 * turns the map north up and flat. Lettered and two-toned, so it never reads as the pill's wind
 * arrow or the scent cone. It speaks which way the map faces. Ours, not MapLibre's ornament: that
 * one is a fixed native image (no theme tokens, no spoken name and no 48 px target), hidden while
 * north up by default.
 */
export function MapCompass({ bearing, live, onPress }: Props) {
  const styles = useStyles();
  const turn = live
    ? live.interpolate({ inputRange: [0, 360], outputRange: [dialTurn(0), dialTurn(360)] })
    : dialTurn(bearing);
  return (
    <Pressable
      testID="map-compass"
      accessibilityRole="button"
      accessibilityLabel={COMPASS_WORDS.label}
      accessibilityHint={COMPASS_WORDS.hint}
      accessibilityValue={{ text: COMPASS_WORDS.facing(bearing) }}
      onPress={onPress}
      hitSlop={hitSlop(COMPASS_DIAL.height, COMPASS_DIAL.width)}
      style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
    >
      <Animated.View
        testID="map-compass-dial"
        style={[styles.dial, { transform: [{ rotate: turn }] }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <CompassNeedle />
        {/*
          A mark on the dial, not words (the compass speaks which way the map faces): at the map's
          13 px, fixed so it stays on the dial at any text size.
        */}
        <Text
          testID="map-compass-letter"
          maxFontSizeMultiplier={1}
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={styles.letter}
        >
          {COMPASS_WORDS.north}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/** The needle: its north half in the north arrow's red, its south half a muted outline. */
function CompassNeedle() {
  const styles = useStyles();
  const ui = useUiTheme();
  const [cx, cy] = [COMPASS_DIAL.width / 2, COMPASS_DIAL.height / 2];
  const shape = compassNeedle(cx, cy);
  return (
    <Svg width={COMPASS_DIAL.width} height={COMPASS_DIAL.height} style={styles.fill}>
      <Path testID="map-compass-north" d={shape.north} fill={ui.colors.alert} />
      <Path
        testID="map-compass-south"
        d={shape.south}
        fill="none"
        stroke={ui.colors['muted-foreground']}
        strokeWidth={needle.outline}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  );
}

const useStyles = makeUiStyles((ui) => ({
  // One icon group cell on its own: the group's surface, one cell tall inside its edge.
  cell: { ...groupSurface(ui), width: COMPASS_WIDTH, height: COMPASS_HEIGHT },
  pressed: { backgroundColor: ui.colors.accent },
  dial: { width: COMPASS_DIAL.width, height: COMPASS_DIAL.height },
  fill: { position: 'absolute', top: 0, left: 0 },
  // The N's line box, centred on `letter` above the dial's middle, as wide as the dial.
  letter: {
    ...NORTH_TEXT,
    position: 'absolute',
    left: 0,
    width: COMPASS_DIAL.width,
    top: COMPASS_DIAL.height / 2 + letter - NORTH_TEXT.lineHeight / 2,
    textAlign: 'center',
    includeFontPadding: false,
    color: ui.colors.foreground,
  },
}));
