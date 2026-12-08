import { mapChrome, uiColorName, type UiColorName } from '@huntclub/design';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { makeUiStyles, uiText, useTextScale } from '../../theme';
import { useMapUiColors } from '../mapStyleTheme';

const { text: LABEL_TEXT, maxWidth: LABEL_MAX_WIDTH } = mapChrome.labels;

/** The widest gap, px, between neighbouring copies on one ring of the halo. */
const HALO_MAX_GAP = 1.25;

/**
 * Where the halo's copies sit around the text. React Native has no text stroke, and a text
 * shadow blurs, so the halo is the words drawn in the halo colour at each step, under the words
 * themselves; the same on iOS and Android. One ring of copies at `halo` px drew an outline with a
 * gap inside it, speckled on thin 13 px strokes (UI review 2026-12-03), so the copies fill two
 * rings, at half the halo and at the halo, never more than HALO_MAX_GAP px apart: a solid halo.
 */
export const HALO_STEPS = [LABEL_TEXT.halo / 2, LABEL_TEXT.halo].flatMap((radius) => {
  const count = Math.max(8, 4 * Math.ceil((2 * Math.PI * radius) / HALO_MAX_GAP / 4));
  const round = (n: number) => Math.round(n * 100) / 100;
  return Array.from({ length: count }, (_, i) => {
    const angle = (i * 2 * Math.PI) / count;
    return { dx: round(Math.cos(angle) * radius), dy: round(Math.sin(angle) * radius) };
  });
});

/**
 * A second line's ink: `--foreground` by default (a hunter's "2 min ago": muted grey over aerial
 * imagery did not read, UI review 2026-12-03); `fresh` for a stand that is open; `warning` for
 * someone who asked for a hand (Ask for a Hand's gold, text on every surface).
 */
export type LabelDetailTone = Extract<UiColorName, 'foreground' | 'fresh' | 'warning'>;

type Props = {
  /** The words as drawn (`mapLabelText`: cut to fit the label's 140 px). */
  text: string;
  /** A second line, 13/400 (redesign spec 2, map label second line): a hunter's age, "Available". */
  detail?: string;
  detailTone?: LabelDetailTone;
  /** `primary-text` for the one orange label, "You" (redesign spec 1.2). */
  color?: Extract<UiColorName, 'foreground' | 'primary-text'>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** `none` for a name that takes no taps (a zone's), so they reach what is under it. */
  pointerEvents?: 'none' | 'auto';
  /** Px between letters: a zone's name is letter-spaced (`ZONE_LABEL_SPACING`). */
  letterSpacing?: number;
};

/**
 * Words on the map with no box (redesign spec 2, `mapChrome.labels.text`): the first line 13/600
 * in `--foreground` (or `color`), an optional second line 13/400 in `--foreground` (or its tone),
 * both on a solid halo of
 * `--map-halo` (light on dark in the dark theme, dark on light in daylight), one line each within
 * the 140 px cap (at large text a line wraps within it; `placeMapLabels` sizes the box to its
 * lines). Only the words are read out; the halo's copies are hidden from screen readers.
 */
export function MapLabel({
  text,
  detail,
  detailTone = 'foreground',
  color = uiColorName(LABEL_TEXT.color),
  style,
  testID,
  pointerEvents = 'auto',
  letterSpacing,
}: Props) {
  const styles = useStyles();
  // The map style's theme (Night Scout's dark on a daylight phone), not only the app's.
  const colors = useMapUiColors();
  const spaced = letterSpacing ? { letterSpacing } : null;
  return (
    <View testID={testID} pointerEvents={pointerEvents} style={[styles.label, style]}>
      <HaloLine text={text} style={[styles.name, spaced, { color: colors[color] }]} />
      {detail ? (
        <HaloLine text={detail} style={[styles.detail, { color: colors[detailTone] }]} />
      ) : null}
    </View>
  );
}

/** One line of a label: its halo's copies under it, then the words. */
function HaloLine({ text, style }: { text: string; style: StyleProp<object> }) {
  const styles = useStyles();
  const halo = useMapUiColors()[uiColorName(LABEL_TEXT.haloColor)];
  const { maxMultiplier } = useTextScale();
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
            maxFontSizeMultiplier={maxMultiplier}
            style={[style, styles.halo, { color: halo, left: dx, right: -dx, top: dy }]}
          >
            {text}
          </Text>
        ))}
      </View>
      <Text maxFontSizeMultiplier={maxMultiplier} style={style}>
        {text}
      </Text>
    </View>
  );
}

const useStyles = makeUiStyles(() => ({
  label: { maxWidth: LABEL_MAX_WIDTH, padding: LABEL_TEXT.halo },
  haloLayer: { ...StyleSheet.absoluteFill },
  name: { ...uiText('mapLabel'), fontSize: LABEL_TEXT.size },
  detail: { ...uiText('mapDetail'), fontSize: LABEL_TEXT.size },
  halo: { position: 'absolute' },
}));
