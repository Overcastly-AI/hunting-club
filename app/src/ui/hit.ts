import type { Insets } from 'react-native';

import { uiThemes } from '../theme';

/** The touch hit area (owner rule: 48 x 48), the same in both themes. */
export const HIT = uiThemes.dark.control.hit;

/**
 * The hitSlop that grows a control drawn `height` tall (and, for a square, `width` wide) to the
 * 48 x 48 hit area, centred, never by inflating the drawn box (redesign spec 3).
 */
export function hitSlop(height: number, width?: number): Insets {
  const vertical = Math.max(0, (HIT - height) / 2);
  const horizontal = width === undefined ? 0 : Math.max(0, (HIT - width) / 2);
  return { top: vertical, bottom: vertical, left: horizontal, right: horizontal };
}
