import { MOBILE_TAB_BAR_HEIGHT } from '@huntclub/design';

import { maxFontScale, sizes } from '../../theme';
import {
  LIBRARY_TAB_ITEM_PADDING,
  TAB_BAR_HEIGHT,
  TAB_BAR_PADDING,
  TAB_ICON_GAP,
  TAB_ICON_SIZE,
  TAB_LABEL_TEXT,
  TAB_LABEL_MAX_LINES,
  tabBarHeight,
  tabLabelLines,
  tabLabelPosition,
  tabLabelScale,
} from '../tabBarLayout';

const PADDING = 2 * (LIBRARY_TAB_ITEM_PADDING + TAB_BAR_PADDING) + TAB_ICON_SIZE + TAB_ICON_GAP;
const LINE = TAB_LABEL_TEXT.lineHeight;
/** iPhone home-indicator inset (34) and a device with none (Android 3-button nav). */
const INSETS = [34, 0];

describe('tabBarHeight', () => {
  it.each(INSETS)(
    'fits the icon, one label line and padding and a %i px bottom inset',
    (bottomInset) => {
      const height = tabBarHeight({ fontScale: 1, bottomInset });
      expect(height - bottomInset).toBeGreaterThanOrEqual(LINE + PADDING);
      expect(height - bottomInset).toBeGreaterThanOrEqual(sizes.minTapTarget);
      // Redesign spec 6.2: the bar is 56 above the safe area at the default text size.
      expect(height - bottomInset).toBe(TAB_BAR_HEIGHT);
    },
  );

  it.each(INSETS)(
    'fits the icon, two lines of 200%% text and a %i px bottom inset',
    (bottomInset) => {
      const height = tabBarHeight({ fontScale: 2, bottomInset });
      expect(height - bottomInset).toBeGreaterThanOrEqual(
        TAB_LABEL_MAX_LINES * LINE * maxFontScale + PADDING,
      );
    },
  );

  it('grows with the text size and stops growing at the cap', () => {
    const at = (fontScale: number) => tabBarHeight({ fontScale, bottomInset: 0 });
    expect(at(1.3)).toBeGreaterThan(at(1));
    expect(at(2)).toBeGreaterThan(at(1.3));
    expect(at(3.1)).toBe(at(maxFontScale));
  });

  it('never shrinks below the default for text smaller than 100%', () => {
    expect(tabBarHeight({ fontScale: 0.85, bottomInset: 0 })).toBe(
      tabBarHeight({ fontScale: 1, bottomInset: 0 }),
    );
  });
});

describe('tabBarHeight on a short window (a phone on its side)', () => {
  /** iPhone on its side (21) and Android with gesture navigation (0). */
  const SIDE_INSETS = [21, 0];
  const short = (fontScale: number, bottomInset = 0) =>
    tabBarHeight({ fontScale, bottomInset, short: true });

  it.each(SIDE_INSETS)(
    "is the web's 48 px above a %i px inset at the default text size",
    (inset) => {
      expect(short(1, inset)).toBe(MOBILE_TAB_BAR_HEIGHT.short + inset);
      expect(short(1, inset) - inset).toBeLessThan(tabBarHeight({ fontScale: 1, bottomInset: 0 }));
    },
  );

  it('fits the icon and one line of enlarged text beside it, and stops at the cap', () => {
    expect(short(2)).toBeGreaterThanOrEqual(LINE * maxFontScale);
    expect(short(2)).toBeGreaterThan(short(1));
    expect(short(3.1)).toBe(short(maxFontScale));
    expect(short(0.85)).toBe(short(1));
  });

  it('puts each word beside its icon on one line, upright under it on up to two', () => {
    expect([tabLabelPosition(true), tabLabelLines(true)]).toEqual(['beside-icon', 1]);
    expect([tabLabelPosition(false), tabLabelLines(false)]).toEqual([
      'below-icon',
      TAB_LABEL_MAX_LINES,
    ]);
  });
});

describe('tabLabelScale', () => {
  it('follows the system text size between 100% and the cap', () => {
    expect(tabLabelScale(0.8)).toBe(1);
    expect(tabLabelScale(1.5)).toBe(1.5);
    expect(tabLabelScale(3)).toBe(maxFontScale);
  });
});
