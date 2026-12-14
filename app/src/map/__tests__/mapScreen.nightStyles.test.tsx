// The surfaces over the Map tab on the night styles, and the tab bar under it.
import { surfaceTheme, themes, MIN_TEXT_CONTRAST, MIN_UI_CONTRAST } from '@huntclub/design';
import { floatingContrast, offRedLight } from '@huntclub/design/testing';
import {
  BASEMAP_LAYER_IDS,
  basemapThumbName,
  chooseMapStyle,
  mapStyleIdOf,
  DEFAULT_LAYER_CHOICES,
  switchOverlay,
} from '@huntclub/shared';
import { fireEvent, screen } from '@testing-library/react-native';
import { byId } from '../../test-utils/mapChromeRects';
import { GROUND } from '../../test-utils/mapFixtures';
import { showMap, mapScreenHooks } from '../../test-utils/showMap';
import { colorsOnScreen, mapPictureColors, offThemeColors } from '../../test-utils/themeAudit';
import { CONTROL_LABELS } from '../components/MapControls';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => jest.requireActual('../../test-utils/mapScreenModules').router);
jest.mock('expo-sqlite', () => jest.requireActual('../../test-utils/mapScreenModules').sqlite);
jest.mock('../useMapPacks', () => jest.requireActual('../../test-utils/mapScreenModules').mapPacks);
jest.mock(
  '../useYourLocation',
  () => jest.requireActual('../../test-utils/fakeYourLocation').fakeYourLocationModule,
);
jest.mock(
  '../../weather/useConditions',
  () => jest.requireActual('../../test-utils/mapScreenModules').conditions,
);
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('../../test-utils/mapScreenModules').safeArea,
);
jest.mock(
  'react-native/Libraries/Utilities/useWindowDimensions',
  () => jest.requireActual('../../test-utils/mapScreenModules').windowDimensions,
);
mapScreenHooks();

// UI Director's ruling (2026-12-11): on the night styles every surface floating over the map takes
// the style's theme, not the app's: Red light's reds and Night Scout's dark in both app themes (a
// white slab on a red-light map ruins night vision). Hybrid, Topo and Aerial keep the app's.
/** The floating pieces: the pill, the icon stack, the compass, the sheet and the legend. */
const SURFACES = [
  'map-chrome-pill',
  'map-chrome-stack',
  'map-chrome-compass',
  'map-chrome-sheet',
  'map-chrome-legend',
];

describe('the surfaces over the map on the night styles', () => {
  describe.each(['light', 'dark'] as const)('in the %s app theme', (appTheme) => {
    it.each(['nightScout', 'redLight'] as const)(
      'draws the pill, stack, compass, sheet, legend and Layers on %s in its theme, at WCAG AA',
      async (id) => {
        const layers = switchOverlay(chooseMapStyle(DEFAULT_LAYER_CHOICES, id), 'publicLand', true);
        const style = mapStyleIdOf(layers, appTheme);
        const expected = surfaceTheme(style, appTheme);
        expect(expected).toBe(id === 'redLight' ? 'red' : 'dark');
        await showMap({ layers, theme: appTheme, ground: GROUND });
        // Only the surfaces' theme and the map's own picture (the legend's swatches and words).
        const allowed = mapPictureColors(expected);
        for (const testID of SURFACES)
          expect(offThemeColors(byId(testID), expected, allowed)).toEqual([]);
        // Layers and its thumbnails too: red light's pictures on its own surfaces.
        await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
        const sheet = (await screen.findByText('Map layers')).parent!.parent!;
        expect(offThemeColors(sheet, expected, allowed)).toEqual([]);
        if (expected === 'red')
          for (const basemap of BASEMAP_LAYER_IDS)
            expect(
              screen.getAllByTestId(`basemap-thumb-${basemapThumbName(basemap, 'red')}`, {
                includeHiddenElements: true,
              }).length,
            ).toBeGreaterThan(0);
        const { text, icon } = floatingContrast(themes[expected], style);
        expect(text).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
        expect(icon).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
      },
    );

    it('keeps the app’s theme on the surfaces over Hybrid', async () => {
      await showMap({ theme: appTheme, ground: GROUND });
      for (const testID of SURFACES.slice(0, 4))
        expect(offThemeColors(byId(testID), appTheme, mapPictureColors(appTheme))).toEqual([]);
    });
  });
});

describe('the surfaces over the map on the night styles', () => {
  it('draws nothing near-white or blue on the Map tab on Red light in a daylight app', async () => {
    const layers = switchOverlay(
      chooseMapStyle(DEFAULT_LAYER_CHOICES, 'redLight'),
      'publicLand',
      true,
    );
    const { container } = await showMap({ layers, theme: 'light', ground: GROUND });
    expect(offRedLight(colorsOnScreen(container))).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
    await screen.findByText('Map layers');
    expect(offRedLight(colorsOnScreen(container))).toEqual([]);
  });

  // UI Director's review of PR 370 (2026-12-11): the tab bar under the map takes the same theme.
  describe.each(['light', 'dark'] as const)('in the %s app theme', (appTheme) => {
    it.each(['hybrid', 'nightScout', 'redLight'] as const)(
      'gives the tab bar under the map on %s its surfaces’ theme',
      async (id) => {
        const layers = chooseMapStyle(DEFAULT_LAYER_CHOICES, id);
        const onTabBarTheme = jest.fn();
        const { unmount } = await showMap({ layers, theme: appTheme, onTabBarTheme });
        const expected = surfaceTheme(mapStyleIdOf(layers, appTheme), appTheme);
        expect(onTabBarTheme).toHaveBeenLastCalledWith(expected);
        if (id === 'redLight') expect(expected).toBe('red');
        // Gone with the map.
        await unmount();
        expect(onTabBarTheme).toHaveBeenLastCalledWith(null);
      },
    );
  });
});
