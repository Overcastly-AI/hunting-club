import { MOBILE_TAB_BAR_HEIGHT } from '@huntclub/design';

import { maxFontScale, spacing, uiThemes } from '../theme';

const { control, text } = uiThemes.dark;

/**
 * Padding React Navigation puts inside every bottom-tab button
 * (`tabVerticalUiKit` in its BottomTabItem). It can't be styled away, so the
 * height calculation has to include it.
 */
export const LIBRARY_TAB_ITEM_PADDING = 5;

/** Space between the tab button and the edge of the bar, above and below. */
export const TAB_BAR_PADDING = spacing.xs;

/** Tab icons sit above the labels at the touch icon size, 20 (redesign spec 6.2). */
export const TAB_ICON_SIZE = control.icon;

/** Between a tab's icon and the word under it, px (redesign spec 6.2). */
export const TAB_ICON_GAP = spacing[1] / 2;

/** The selected tab's mark: 24 x 2 in `--foreground` on the bar's top edge (redesign spec 6.2). */
export const TAB_INDICATOR = { width: 24, height: 2 } as const;

/** The upright bar above the safe area at the default text size: 56 (redesign spec 6.2). */
export const TAB_BAR_HEIGHT = control.tabBar;

/** The tab words' type: 13/500 (redesign spec 2). */
export const TAB_LABEL_TEXT = text.tabLabel;

/** Long labels wrap onto a second line at large text sizes instead of clipping. */
export const TAB_LABEL_MAX_LINES = 2;

/**
 * Where each tab's word goes: under its icon, or on a short window (a phone on its side,
 * `isShortWindow`) beside it on one line, as the web's tab bar does there (and iOS on its side).
 */
export const tabLabelPosition = (short: boolean) => (short ? 'beside-icon' : 'below-icon');

/** Lines a tab's word may take: one beside its icon, else up to `TAB_LABEL_MAX_LINES`. */
export const tabLabelLines = (short: boolean) => (short ? 1 : TAB_LABEL_MAX_LINES);

/** The gap between a tab's icon and its word beside it, px. */
export const TAB_LABEL_BESIDE_GAP = spacing.sm;

/** The text size the tab labels actually render at: the system scale, capped at `maxFontScale`. */
export function tabLabelScale(fontScale: number): number {
  return Math.min(Math.max(fontScale, 1), maxFontScale);
}

/**
 * Height of the bottom tab bar, including the bottom safe-area inset: 56 (redesign spec 6.2), or
 * taller to fit the icon, the label under it and the padding around them.
 *
 * At the default text size a label fits on one line. Above it, room for two
 * lines is reserved, because the longest labels wrap at a quarter of a phone's
 * width once text is enlarged.
 *
 * On a short window (`short`, a phone on its side) the word sits beside its icon on one line,
 * and the bar is one tap target tall (`MOBILE_TAB_BAR_HEIGHT.short`, the web's rule), growing
 * only for enlarged text, so the short map keeps more of its height.
 */
export function tabBarHeight({
  fontScale,
  bottomInset,
  short = false,
}: {
  fontScale: number;
  bottomInset: number;
  short?: boolean;
}): number {
  const scale = tabLabelScale(fontScale);
  const padding = 2 * (LIBRARY_TAB_ITEM_PADDING + TAB_BAR_PADDING);
  if (short) {
    const line = Math.ceil(TAB_LABEL_TEXT.lineHeight * scale);
    return (
      Math.max(MOBILE_TAB_BAR_HEIGHT.short, Math.max(TAB_ICON_SIZE, line) + padding) + bottomInset
    );
  }
  const lines = scale > 1 ? TAB_LABEL_MAX_LINES : 1;
  const labelHeight = Math.ceil(lines * TAB_LABEL_TEXT.lineHeight * scale);
  return (
    Math.max(TAB_BAR_HEIGHT, TAB_ICON_SIZE + TAB_ICON_GAP + labelHeight + padding) + bottomInset
  );
}
