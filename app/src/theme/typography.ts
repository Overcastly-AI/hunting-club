import type { TextStyle } from 'react-native';

import { colors, sizes } from '@huntclub/design';

// Platform-neutral type tokens live in @huntclub/design; this file only adds the React Native
// helpers the map and the screens use beside uiText (ui.ts).

/**
 * Fixed-width digits (the type scale's `tabularNums`), for numbers that change in place,
 * such as a clock or a code being typed, so the text beside them does not jump.
 */
export const tabularNums = { fontVariant: ['tabular-nums'] } as const satisfies TextStyle;

/**
 * Largest system text size the app follows (spec: support up to 200%). Pass it
 * as `maxFontSizeMultiplier` wherever text must stay inside a fixed layout.
 */
export const maxFontScale = 2;

/**
 * How many times its size map text is drawn at the system text size `fontScale`: followed up to
 * `maxFontScale`, never below 1 (placement keeps room for the 13 px minimum). The shared label
 * placement (`placeMapLabels`) sizes each label's box to the lines it wraps to at this scale.
 */
export const mapTextScale = (fontScale: number) => Math.min(maxFontScale, Math.max(1, fontScale));

/** Dark outline behind all text drawn on the map (map-halo token, 3 px). */
export const mapTextHalo = {
  textShadowColor: colors.mapHalo,
  textShadowRadius: sizes.mapHaloWidth,
  textShadowOffset: { width: 0, height: 0 },
} as const satisfies TextStyle;
