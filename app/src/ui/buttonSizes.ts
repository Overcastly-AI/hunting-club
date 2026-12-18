import { mapChrome, sizes, type UiControlName } from '@huntclub/design';
import type { Insets, ViewStyle } from 'react-native';

import { spacing as space, type UiTheme } from '../theme';
import { hitSlop } from './hit';

/** Drawn 36 / 40 / 44 tall (icon 40 and icon-sm 36 square); the hit area is 48 via hitSlop. */
export const BUTTON_SIZES = ['sm', 'default', 'lg', 'icon', 'icon-sm'] as const;
export type ButtonSize = (typeof BUTTON_SIZES)[number];

/**
 * The app's own sizes (redesign spec 3; not in the web's kit, so not in BUTTON_SIZES): for the
 * Map tab's sheet, `action`, Check In or Check Out, 48 tall, at least 128 wide, 16/600, and
 * `icon-action`, Ask for a Hand, at least a 48 square: a 22 icon over its short word (13 px, the
 * map controls' word under their icon), the name spoken in full (`spoken`); and `cta`, a
 * first-run screen's one full-width call to action (sign-in's Send code and its code step's
 * Sign in, Design 2026-12-17),
 * 52 tall like the map's controls (`sizes.control`), 16/600.
 */
export const APP_BUTTON_SIZES = ['action', 'icon-action', 'cta'] as const;
export type AppButtonSize = (typeof APP_BUTTON_SIZES)[number];

/** Each size's drawn height (the web's `h-control-*` / `size-control-icon*`). */
export const BUTTON_SIZE_CONTROL: Record<ButtonSize, UiControlName> = {
  sm: 'controlSm',
  default: 'control',
  lg: 'controlLg',
  icon: 'controlIcon',
  'icon-sm': 'controlIconSm',
};

/** Side padding and icon-to-label gap per size (the web's px-3 / px-4 / px-6, gap-1.5 / gap-2). */
export const BUTTON_PADDING: Record<ButtonSize, number> = {
  sm: space[3],
  default: space[4],
  lg: space[6],
  icon: 0,
  'icon-sm': 0,
};
const GAP: Record<ButtonSize, number> = {
  sm: space[1] + space[1] / 2,
  default: space[2],
  lg: space[2],
  icon: 0,
  'icon-sm': 0,
};

export const isIconSize = (size: ButtonSize | AppButtonSize) =>
  size === 'icon' || size === 'icon-sm';

/** Drawn height, side padding and icon-to-label gap of any size, the app's own two included. */
export function sizeBox(size: ButtonSize | AppButtonSize, ui: UiTheme) {
  if (size === 'cta') return { height: sizes.control, padding: space[6], gap: space[2] };
  if (size === 'action' || size === 'icon-action') {
    return {
      height: mapChrome.sheet.actionRow,
      padding: size === 'action' ? mapChrome.sheet.checkIn.padding : 0,
      gap: size === 'action' ? space[2] : 0,
    };
  }
  return {
    height: ui.control[BUTTON_SIZE_CONTROL[size]],
    padding: BUTTON_PADDING[size],
    gap: GAP[size],
  };
}

/** A button's box for its size: a square icon, the icon over its word, or a row. */
export function shapeOf({
  iconOnly,
  stacked,
  link,
  height,
  box,
}: {
  iconOnly: boolean;
  stacked: boolean;
  link: boolean;
  height: number;
  box: ReturnType<typeof sizeBox>;
}): ViewStyle {
  if (iconOnly) return { width: height, height, minHeight: height };
  if (stacked)
    return {
      minWidth: height,
      minHeight: height,
      paddingHorizontal: space[1],
      flexDirection: 'column',
    };
  return { minHeight: height, paddingHorizontal: link ? 0 : box.padding, gap: box.gap };
}

/**
 * A button's hitSlop to the tap-target floor. An icon-only or stacked button may be drawn only
 * `height` wide (shapeOf), so it grows sideways too; a row's label and padding make it wider than
 * the floor.
 */
export function hitSlopOf({
  iconOnly,
  stacked,
  height,
}: {
  iconOnly: boolean;
  stacked: boolean;
  height: number;
}): Insets {
  return hitSlop(height, iconOnly || stacked ? height : undefined);
}
