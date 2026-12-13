import type { Insets, ViewStyle } from 'react-native';

import { sizes } from '../theme';

/**
 * The hitSlop that grows a control drawn `height` tall (and, for a square, `width` wide) to the
 * 48 x 48 hit area (owner rule; `sizes.minTapTarget`, the one tap-target token), centred, never by inflating the drawn box (redesign spec 3).
 */
export function hitSlop(height: number, width?: number): Insets {
  const vertical = Math.max(0, (sizes.minTapTarget - height) / 2);
  const horizontal = width === undefined ? 0 : Math.max(0, (sizes.minTapTarget - width) / 2);
  return { top: vertical, bottom: vertical, left: horizontal, right: horizontal };
}

/** A 48 x 48 box with its content centred: a small mark's whole tap target on the map. */
export const TAP_TARGET_BOX = {
  width: sizes.minTapTarget,
  height: sizes.minTapTarget,
  alignItems: 'center',
  justifyContent: 'center',
} as const satisfies ViewStyle;
