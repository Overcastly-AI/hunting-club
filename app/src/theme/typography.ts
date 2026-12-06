import type { TextStyle, ViewStyle } from 'react-native';

import {
  DEFAULT_TEXT_SIZE_PREFERENCE,
  type MapPicture,
  MAX_TEXT_SCALE,
  sizes,
  textScaleFor,
} from '@huntclub/design';

// Platform-neutral type tokens live in @huntclub/design; this file only adds the React Native
// helpers the map and the screens use beside uiText (ui.ts).

/**
 * Fixed-width digits (the type scale's `tabularNums`), for numbers that change in place,
 * such as a clock or a code being typed, so the text beside them does not jump.
 */
export const tabularNums = { fontVariant: ['tabular-nums'] } as const satisfies TextStyle;

/**
 * Largest text size the app draws (spec: support up to 200%). Text that must stay inside a fixed
 * layout stops there: its `maxFontSizeMultiplier` is `useTextScale().maxMultiplier`, which is this
 * at the phone's own text size.
 */
export const maxFontScale = MAX_TEXT_SCALE;

/**
 * How many times its size map text is drawn at the system text size `fontScale` when following
 * the phone: up to `maxFontScale`, never below 1 (placement keeps room for the 13 px minimum).
 * The shared label placement (`placeMapLabels`) sizes each label's box to the lines it wraps to
 * at this scale; with a Text size of its own the app passes `useTextScale().scale` instead.
 */
export const mapTextScale = (fontScale: number) =>
  textScaleFor(DEFAULT_TEXT_SIZE_PREFERENCE, fontScale).scale;

/** The outline behind all text drawn on the map, in the map's picture (its halo, 3 px). */
export const mapTextHalo = (picture: MapPicture) =>
  ({
    textShadowColor: picture.halo,
    textShadowRadius: sizes.mapHaloWidth,
    textShadowOffset: { width: 0, height: 0 },
  }) as const satisfies TextStyle;

/** The same halo under a mark drawn on the map (the scale bar, a legend's swatches, a cross). */
export const mapMarkHalo = (picture: MapPicture) =>
  ({
    shadowColor: picture.halo,
    shadowOpacity: 1,
    shadowRadius: sizes.mapHaloWidth,
    shadowOffset: { width: 0, height: 0 },
  }) as const satisfies ViewStyle;
