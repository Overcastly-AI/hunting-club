import { UI_BORDER_WIDTH, UI_MIN_TEXT } from '@huntclub/design';
import { Animated, Pressable } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';

import { makeUiStyles, useUiTheme } from '../../theme';
import { hitSlop } from '../../ui';
import { compassWord } from '../geo';
import { GROUP_CELL } from './MapControls';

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
} as const;

/** The map counts as turned once its bearing is this many degrees off north. */
const ROTATED_DEG = 0.5;

/** Whether the map is turned away from north up. */
export const isRotated = (bearing: number) => {
  const off = ((bearing % 360) + 360) % 360;
  return Math.min(off, 360 - off) >= ROTATED_DEG;
};

/** The disc: as wide as the icon group above it, so the right edge reads as one column. */
export const COMPASS_SIZE = GROUP_CELL.width;
/** The red north tab at the disc's rim, and the quiet ticks at east, south and west. */
const TAB = { half: 5, depth: 8 } as const;
const TICK = 4;
/**
 * The N, drawn as a mark like the tab (a glyph on a dial, its words spoken), at the map's 13 px
 * text height so it is never smaller than a map label: three strokes, upright on the dial.
 */
const LETTER = { height: UI_MIN_TEXT, width: 10, stroke: 2.25 } as const;

/** The N's strokes, centred on (x, y): up the left, down the diagonal, up the right. */
const letterN = (x: number, y: number) => {
  const [l, r] = [x - LETTER.width / 2, x + LETTER.width / 2];
  const [t, b] = [y - LETTER.height / 2, y + LETTER.height / 2];
  return `M ${l} ${b} L ${l} ${t} L ${r} ${b} L ${r} ${t}`;
};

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
 * The map's compass: a round HUD dial under the icon group, always shown. Its N and red tab point
 * to true north and turn with the map; a tap turns the map north up and flat. Round, with N
 * marked, so it never reads as the pill's wind arrow or the scent cone. It speaks which way the
 * map faces. Ours, not MapLibre's ornament: that one is a fixed native image (no theme tokens,
 * no spoken name and no 48 px target), hidden while north up by default.
 */
export function MapCompass({ bearing, live, onPress }: Props) {
  const styles = useStyles();
  const ui = useUiTheme();
  const turn = live
    ? live.interpolate({ inputRange: [0, 360], outputRange: [dialTurn(0), dialTurn(360)] })
    : dialTurn(bearing);
  const c = COMPASS_SIZE / 2;
  const rim = UI_BORDER_WIDTH;
  return (
    <Pressable
      testID="map-compass"
      accessibilityRole="button"
      accessibilityLabel={COMPASS_WORDS.label}
      accessibilityHint={COMPASS_WORDS.hint}
      accessibilityValue={{ text: COMPASS_WORDS.facing(bearing) }}
      onPress={onPress}
      hitSlop={hitSlop(COMPASS_SIZE, COMPASS_SIZE)}
      style={({ pressed }) => [styles.disc, pressed && styles.pressed]}
    >
      <Animated.View
        testID="map-compass-dial"
        style={[styles.dial, { transform: [{ rotate: turn }] }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Svg width={COMPASS_SIZE} height={COMPASS_SIZE} style={styles.fill}>
          <Path
            testID="map-compass-north"
            d={`M ${c} ${rim} L ${c + TAB.half} ${rim + TAB.depth} L ${c - TAB.half} ${rim + TAB.depth} Z`}
            fill={ui.colors.alert}
          />
          {[90, 180, 270].map((deg) => (
            <Line
              key={deg}
              x1={c}
              y1={rim + 2}
              x2={c}
              y2={rim + 2 + TICK}
              stroke={ui.colors['muted-foreground']}
              strokeWidth={1.5}
              strokeLinecap="round"
              transform={`rotate(${deg} ${c} ${c})`}
            />
          ))}
          <Path
            testID="map-compass-letter"
            d={letterN(c, c + TAB.depth / 4)}
            stroke={ui.colors.foreground}
            strokeWidth={LETTER.stroke}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      </Animated.View>
    </Pressable>
  );
}

const useStyles = makeUiStyles((ui) => ({
  disc: {
    width: COMPASS_SIZE,
    height: COMPASS_SIZE,
    borderRadius: COMPASS_SIZE / 2,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors['hud-border'],
    backgroundColor: ui.colors.hud,
    boxShadow: ui.effects['ui-shadow-lg'],
    overflow: 'hidden',
  },
  pressed: { backgroundColor: ui.colors.accent },
  // The dial fills the disc inside its rim and turns about the disc's middle.
  dial: {
    position: 'absolute',
    top: -UI_BORDER_WIDTH,
    left: -UI_BORDER_WIDTH,
    width: COMPASS_SIZE,
    height: COMPASS_SIZE,
  },
  fill: { position: 'absolute', top: 0, left: 0 },
}));
