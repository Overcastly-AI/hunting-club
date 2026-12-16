// The Map tab's Layers sheet: basemaps, overlays, Info, credits and the choices kept on the phone.
import {
  BASEMAP_LAYER_IDS,
  BASEMAP_LAYERS,
  basemapThumbName,
  buildMapStyle,
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  type LayerChoices,
  creditLine,
  creditWords,
  CREDIT_WORDS,
  mapCredits,
  layerAttribution,
  layerInfoLabel,
  layerInfoLines,
  MAP_DATA_WORDS,
  OVERLAY_LAYERS,
  switchOverlay,
  BACK_TO_LAYERS,
  RESET_LAYERS,
} from '@huntclub/shared';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { loadLayerChoices, saveLayerChoices } from '../../db/mapLayers';
import { num } from '../../test-utils/mapChromeRects';
import { GROUND } from '../../test-utils/mapFixtures';
import { phoneDb } from '../../test-utils/mapScreenModules';
import { showMap, map, footerCredit, openLayers, mapScreenHooks } from '../../test-utils/showMap';
import { nodeStyle as flat } from '../../test-utils/styles';
import { sizes } from '../../theme';
import { BASEMAP_THUMBS } from '../basemapThumbs';
import { recentLabel } from '../components/layers/layersWords';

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

/** Whether a basemap's thumbnail is the chosen one. */
const chosen = (name: string) =>
  screen.getByRole('button', { name }).props.accessibilityState.selected as boolean;

/** The layers as the hunter leaves them below: Topo, Hunters off and on again, Stands off. */
const LEFT = switchOverlay(
  switchOverlay(
    switchOverlay(chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo'), 'hunters', false),
    'hunters',
    true,
  ),
  'stands',
  false,
);

/**
 * The Map tab opened, as after a restart (offline), on the phone holding LEFT, its Layers open. A
 * restart is the save and this read: each has its own test, so neither draws the Map tab twice.
 */
async function openOnLeft() {
  await saveLayerChoices(phoneDb.current!, LEFT);
  await showMap();
  await openLayers();
}

describe('the Layers sheet', () => {
  it("keeps the hunter's choices on the phone as they are made", async () => {
    await showMap();
    await openLayers();
    await fireEvent.press(screen.getByRole('button', { name: 'Topo' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'Hunters checked in' }));
    expect(chosen('Topo')).toBe(true);
    // The switch turned off goes nowhere; one turned back on is Recent.
    await fireEvent.press(screen.getByRole('switch', { name: 'Hunters checked in' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'Stands' }));
    expect(await loadLayerChoices(phoneDb.current!)).toEqual(LEFT);
  });

  it('opens as it was left after a restart (offline)', async () => {
    await openOnLeft();
    expect(chosen('Topo')).toBe(true);
    expect(screen.getByRole('switch', { name: 'Stands' })).toHaveProp('accessibilityState', {
      checked: false,
      disabled: false,
    });
    expect(
      screen.getByRole('togglebutton', { name: recentLabel('Hunters checked in') }),
    ).toBeTruthy();
  });

  it('puts Hybrid and every switch back with Reset to default', async () => {
    await openOnLeft();
    await fireEvent.press(screen.getByRole('button', { name: RESET_LAYERS }));
    expect(chosen(BASEMAP_LAYERS[DEFAULT_LAYER_CHOICES.basemap].label)).toBe(true);
    expect(screen.getByRole('switch', { name: 'Stands' })).toHaveProp('accessibilityState', {
      checked: true,
      disabled: false,
    });
  });
});

describe('the Layers sheet', () => {
  // UAT 2026-12-05 (iPhone 15): Info and Back changed the sheet's height, so it jumped; Hybrid's
  // Map data ran to nine lines; the basemaps' Offline or Needs signal was plain text.
  it('keeps one sheet height across Info and Back, Map data to one line, and badges the basemaps', async () => {
    await showMap();
    await openLayers();
    const sheetHeight = () =>
      flat(screen.getAllByTestId('sheet', { includeHiddenElements: true }).at(-1)!).height;
    expect(sheetHeight()).toBe('88%');
    await fireEvent.press(
      screen.getByRole('button', { name: layerInfoLabel(OVERLAY_LAYERS.water) }),
    );
    expect(sheetHeight()).toBe('88%');
    await fireEvent.press(screen.getByRole('button', { name: BACK_TO_LAYERS }));
    expect(sheetHeight()).toBe('88%');
    // The title and Close sit over the scrolling rows, never inside them.
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Hybrid' }));
    const hybrid = chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid');
    const data = screen.getByTestId('map-data');
    expect(within(data).getByText(`Map data: ${creditLine(mapCredits(hybrid))}`)).toBeTruthy();
    expect(within(data).queryByText(layerAttribution(hybrid))).toBeNull();
    await fireEvent.press(within(data).getByRole('button', { name: MAP_DATA_WORDS.show }));
    expect(within(data).getByText(layerAttribution(hybrid))).toBeTruthy();
    await fireEvent.press(within(data).getByRole('button', { name: MAP_DATA_WORDS.hide }));
    expect(within(data).queryByText(layerAttribution(hybrid))).toBeNull();
    for (const name of ['Aerial', 'Topo', 'Hybrid']) {
      const thumb = screen.getByRole('button', { name });
      // The rows' Badge (its word spoken as its label), not plain text.
      expect(
        within(thumb).getByLabelText(/^(Offline|Needs signal)$/, { includeHiddenElements: true }),
      ).toBeTruthy();
    }
  });
});

describe('the Layers sheet', () => {
  it("gives each label the row's width: its badge sits on the second line, beside the source", async () => {
    await showMap();
    await openLayers();
    for (const id of ['scent', 'publicLand', 'hillshade', 'stands'] as const) {
      const layer = OVERLAY_LAYERS[id];
      const row = screen.getByRole('switch', { name: layer.label });
      const line = within(row).getByTestId(`layer-second-line-${id}`);
      // The badge and the source line share the second line, wrapping under it at large text.
      expect(within(line).getByText(layer.sourceLine)).toBeTruthy();
      expect(within(line).getByText(/^(Offline|Needs signal)$/)).toBeTruthy();
      expect(flat(line)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
      // The label alone on its line, never beside the badge, at the body size; the row a full target.
      const label = within(row).getByText(layer.label);
      expect(within(line).queryByText(layer.label)).toBeNull();
      expect(flat(label).fontSize).toBeGreaterThanOrEqual(16);
      expect(within(line).getByText(layer.sourceLine)).toHaveStyle({ fontSize: 13 });
      expect(num(flat(row).minHeight)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    }
  });

  it("opens a layer's Info with the catalog's words, and Back returns to the layers", async () => {
    await showMap();
    await openLayers();
    await fireEvent.press(
      screen.getByRole('button', { name: layerInfoLabel(OVERLAY_LAYERS.scent) }),
    );
    for (const line of layerInfoLines(OVERLAY_LAYERS.scent)) {
      expect(screen.getByText(line.text)).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole('button', { name: BACK_TO_LAYERS }));
    expect(await screen.findByRole('switch', { name: 'Stands' })).toBeTruthy();
  });

  it("shows each basemap's bundled still in the app's theme: Topo is Night Scout in the dark", async () => {
    await showMap();
    await openLayers();
    for (const id of BASEMAP_LAYER_IDS) {
      const name = basemapThumbName(id, 'dark');
      const [thumb] = screen.getAllByTestId(`basemap-thumb-${name}`, {
        includeHiddenElements: true,
      });
      expect(thumb!.props.source).toBe(BASEMAP_THUMBS[name]);
    }
    expect(basemapThumbName('topo', 'dark')).toBe('topo-nightScout');
  });
});

describe('the Layers sheet', () => {
  it('draws an overlay switched on into the map style, under everything the app adds over it', async () => {
    await showMap({ ground: GROUND });
    await openLayers();
    const style = () => map().props.mapStyle as { layers: { id: string }[] };
    const ids = (choices: LayerChoices) =>
      buildMapStyle(choices, { theme: 'dark', tileHost: null }).layers.map((l) => l.id);
    // The contours are Hybrid's own (drawn by default).
    expect(style().layers.map((l) => l.id)).toContain('contours-index');
    expect(style().layers.map((l) => l.id)).not.toContain('public-land');
    await fireEvent.press(screen.getByRole('switch', { name: OVERLAY_LAYERS.publicLand.label }));
    // The shared catalog's style, public land in it.
    expect(style().layers.map((l) => l.id)).toEqual(
      ids(switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true)),
    );
    expect(style().layers.map((l) => l.id)).toContain('public-land');
    // A live-only layer says so, and offers its opacity, Medium to start.
    const row = screen.getByRole('switch', { name: OVERLAY_LAYERS.publicLand.label });
    expect(within(row).getByText('Needs signal')).toBeTruthy();
    // (Club zones and the presets' overlays, also on, are at Full.)
    expect(screen.getAllByRole('tab', { name: 'Medium', selected: true })).toHaveLength(1);
    // The club's zones and line are layers the map adds over its style: the rasters stay under.
    expect(
      screen.getByTestId('layer:club-line-stroke', { includeHiddenElements: true }),
    ).toBeTruthy();
    // The credit names it (the footer fits it, or collapses it to its info button).
    expect(mapCredits(switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true))).toContain('padus');
  });
});

describe('the Layers sheet', () => {
  it("switches Hybrid's places, roads and water off and on: the switch says what is drawn", async () => {
    await showMap();
    await openLayers();
    const drawn = () =>
      new Set((map().props.mapStyle as { layers: { id: string }[] }).layers.map((l) => l.id));
    const idsOf = (choices: LayerChoices) =>
      new Set(buildMapStyle(choices, { theme: 'dark' }).layers.map((l) => l.id));
    for (const id of ['labels', 'roads', 'water'] as const) {
      const toggle = () => screen.getByRole('switch', { name: OVERLAY_LAYERS[id].label });
      const checked = () => toggle().props.accessibilityState.checked as boolean;
      // Hybrid draws it, and its switch reads on (UI Director, 2026-12-06: they read off).
      expect(checked()).toBe(true);
      const own = [...idsOf(DEFAULT_LAYER_CHOICES)].filter(
        (layer) => !idsOf(switchOverlay(DEFAULT_LAYER_CHOICES, id, false)).has(layer),
      );
      expect(own.length).toBeGreaterThan(0);
      for (const layer of own) expect(drawn().has(layer)).toBe(true);
      await fireEvent.press(toggle());
      expect(checked()).toBe(false);
      for (const layer of own) expect(drawn().has(layer)).toBe(false);
      await fireEvent.press(toggle());
      expect(checked()).toBe(true);
      for (const layer of own) expect(drawn().has(layer)).toBe(true);
    }
  });
});

describe('the Layers sheet', () => {
  it('credits only the layers that are on: Hybrid names each source once', async () => {
    await showMap();
    await openLayers();
    await fireEvent.press(screen.getByRole('button', { name: 'Aerial' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Hybrid' }));
    // The short credit (USGS, OpenMapTiles and OpenStreetMap, each once) does not fit beside the
    // scale on one line upright, so it collapses to "©" and the info button (never a second line:
    // UI Director's review, 2026-12-10), which lists every credit in full.
    expect(creditLine(mapCredits(DEFAULT_LAYER_CHOICES), 'short')).toBe(
      'USGS, © OpenMapTiles © OSM contributors',
    );
    expect(footerCredit()).toBe('');
    expect(screen.getByText(CREDIT_WORDS.mark, { includeHiddenElements: true })).toBeTruthy();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(
      screen.getByRole('button', { name: CREDIT_WORDS.button, includeHiddenElements: true }),
    );
    expect(alert).toHaveBeenCalledWith(
      CREDIT_WORDS.title,
      creditWords(mapCredits(DEFAULT_LAYER_CHOICES), 'full').join('\n'),
    );
    alert.mockRestore();
  });

  it('lists Night Scout and Red light by name and draws each whatever the app theme', async () => {
    await showMap();
    await openLayers();
    const name = () => (map().props.mapStyle as { name: string }).name;
    for (const style of ['Night Scout', 'Red light']) {
      await fireEvent.press(screen.getByRole('button', { name: style }));
      expect(name()).toBe(style);
      expect(screen.getByRole('button', { name: style, selected: true })).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Hybrid' }));
    expect(name()).toBe('Hunt Hybrid');
  });
});
