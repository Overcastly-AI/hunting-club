// Public land's legend chip on the Map tab (map/__tests__/mapScreen.legend.test.tsx): turning the
// layer on, the chip, its toggle and where it sits over the footer line.
import { LEGEND_WORDS, OVERLAY_LAYERS } from '@huntclub/shared';
import { mapChrome } from '@huntclub/design';
import { fireEvent, screen, within } from '@testing-library/react-native';

import { byId, num } from './mapChromeRects';
import { openLayers } from './showMap';
import { nodeStyle as flat } from './styles';

export const PUBLIC_LAND = OVERLAY_LAYERS.publicLand;

/** Opens Layers and switches public land on. */
export const turnOnPublicLand = async () => {
  await openLayers();
  await fireEvent.press(screen.getByRole('switch', { name: PUBLIC_LAND.label }));
};
export const chip = () =>
  screen.queryByTestId('map-chrome-legend', { includeHiddenElements: true });

/** The chip's line (folded) or header (open): opens or folds it, and says so. */
export const toggle = (open: boolean) => {
  const button = within(chip()!).getByTestId('legend-toggle', { includeHiddenElements: true });
  expect(button.props.accessibilityState).toEqual({ expanded: open });
  expect(button.props.accessibilityHint).toBe(
    open ? LEGEND_WORDS.fold(PUBLIC_LAND.label) : LEGEND_WORDS.open(PUBLIC_LAND.label),
  );
  return button;
};

/**
 * The legend sits bottom left, over the footer line: never on the scale bar or the credit. The
 * footer wraps to two lines on a narrow map: the legend rises with it.
 */
export async function expectLegendOverTheFooter() {
  const at = flat(byId('map-chrome-legend'));
  const footer = flat(byId('map-chrome-footer'));
  expect(at.left).toBe(footer.left);
  expect(num(at.bottom)).toBe(num(footer.bottom) + mapChrome.footer.height + mapChrome.legend.gap);
  await fireEvent(byId('map-chrome-footer'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 2 * mapChrome.footer.height } },
  });
  expect(num(flat(byId('map-chrome-legend')).bottom)).toBe(
    num(footer.bottom) + 2 * mapChrome.footer.height + mapChrome.legend.gap,
  );
}
