import { mapChrome } from '@huntclub/design';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { makeStyles, maxFontScale, uiText, useTheme, type ThemeColorToken } from '../../theme';

const { text: LABEL_TEXT, maxWidth: LABEL_MAX_WIDTH } = mapChrome.labels;

/**
 * Where the halo's copies sit around the text: eight steps of `halo` px around a circle. React
 * Native has no text stroke, and a text shadow blurs, so the halo is the words drawn in the halo
 * colour at each step, under the words themselves. The same on iOS and Android.
 */
export const HALO_STEPS = Array.from({ length: 8 }, (_, i) => {
  const angle = (i * Math.PI) / 4;
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    dx: round(Math.cos(angle) * LABEL_TEXT.halo),
    dy: round(Math.sin(angle) * LABEL_TEXT.halo),
  };
});

/**
 * A second line's ink: muted by default; `fresh` for a stand that is open; `warning` for someone
 * who asked for a hand (Ask for a Hand's gold, text on every surface).
 */
export type LabelDetailTone = Extract<ThemeColorToken, 'textSecondary' | 'fresh' | 'warning'>;

type Props = {
  /** The words as drawn (`mapLabelText`: cut to fit the label's 140 px). */
  text: string;
  /** A second line, 13/400 (redesign spec 2, map label second line): a hunter's age, "Available". */
  detail?: string;
  detailTone?: LabelDetailTone;
  /** `accentText` for the one orange label, "You" (redesign spec 1.2). */
  color?: Extract<ThemeColorToken, 'text' | 'accentText'>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** `none` for a name that takes no taps (an area's), so they reach what is under it. */
  pointerEvents?: 'none' | 'auto';
  /** Px between letters: an area's name is letter-spaced (`AREA_LABEL_SPACING`). */
  letterSpacing?: number;
};

/**
 * Words on the map with no box (redesign spec 2, `mapChrome.labels.text`): the first line 13/600
 * in `--foreground` (or `color`), an optional second line 13/400 muted, both on a halo of
 * `--map-halo` (light on dark in the dark theme, dark on light in daylight), one line each within
 * the 140 px cap (at large text a line wraps within it; `placeMapLabels` sizes the box to its
 * lines). Only the words are read out; the halo's copies are hidden from screen readers.
 */
export function MapLabel({
  text,
  detail,
  detailTone = 'textSecondary',
  color = LABEL_TEXT.color,
  style,
  testID,
  pointerEvents = 'auto',
  letterSpacing,
}: Props) {
  const styles = useStyles();
  const theme = useTheme();
  const spaced = letterSpacing ? { letterSpacing } : null;
  return (
    <View testID={testID} pointerEvents={pointerEvents} style={[styles.label, style]}>
      <HaloLine text={text} style={[styles.name, spaced, { color: theme.colors[color] }]} />
      {detail ? (
        <HaloLine text={detail} style={[styles.detail, { color: theme.colors[detailTone] }]} />
      ) : null}
    </View>
  );
}

/** One line of a label: its halo's copies under it, then the words. */
function HaloLine({ text, style }: { text: string; style: StyleProp<object> }) {
  const styles = useStyles();
  return (
    <View>
      <View
        style={styles.haloLayer}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {HALO_STEPS.map(({ dx, dy }) => (
          <Text
            key={`${dx},${dy}`}
            maxFontSizeMultiplier={maxFontScale}
            style={[style, styles.halo, { left: dx, right: -dx, top: dy }]}
          >
            {text}
          </Text>
        ))}
      </View>
      <Text maxFontSizeMultiplier={maxFontScale} style={style}>
        {text}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((theme) => ({
  label: { maxWidth: LABEL_MAX_WIDTH, padding: LABEL_TEXT.halo },
  haloLayer: { ...StyleSheet.absoluteFill },
  name: { ...uiText('mapLabel'), fontSize: LABEL_TEXT.size },
  detail: { ...uiText('mapDetail'), fontSize: LABEL_TEXT.size },
  halo: { position: 'absolute', color: theme.colors[LABEL_TEXT.haloColor] },
}));
