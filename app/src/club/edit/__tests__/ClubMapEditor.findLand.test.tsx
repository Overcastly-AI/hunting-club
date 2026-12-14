// The club map editor: opening on an editor for the screenshot shots, and finding the land
// (camera, your dot, place search and layers).
import {
  DRAW_SUBJECTS,
  drawTitle,
  EDIT_MENU,
  polygonBounds,
  BASEMAP_LAYERS,
  BASEMAPS,
  CLUB_MAP_LAYER_CHOICES,
  FIND_YOUR_LAND,
  MAP_RESET_CAMERA,
  PLACE_SEARCH_WORDS,
  PLACE_TILE_ZOOM,
  SEARCH_CONTROL,
  TILE_ZOOM_OFFSET,
  PUT_AT_CROSS,
  propertyLinePolygon,
  standEditTitle,
  newStand,
  RESET_LAYERS,
} from '@huntclub/shared';
import {
  BIBB_COUNTY,
  MACON_GA,
  placeSearchFetch,
  type PlaceSearchAnswers,
} from '@huntclub/shared/testing';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { CENTER_ON_ME_ZOOM } from '../../../map/geo';
import { yourAccessibilityLabel } from '../../../map/labels';
import { REGION_START } from '../../../map/useMapOpening';
import { CONTROL_LABELS } from '../../../map/components/MapControls';
import { fakeCamera } from '../../../test-utils/fakeMapLibre';
import { editCopy } from '../copy';

import { fakeYourLocation, fakeYourLocationHooks } from '../../../test-utils/fakeYourLocation';
import { fromMenu, mapReady, openEditor, PLOT, SQUARE } from '../../../test-utils/clubMapEditor';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn() },
}));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));
jest.mock(
  '../../../map/useYourLocation',
  () => jest.requireActual('../../../test-utils/fakeYourLocation').fakeYourLocationModule,
);
fakeYourLocationHooks();

describe('opening on an editor (the screenshot mode shots)', () => {
  const pillTitle = () => screen.getByTestId('edit-pill').props.accessibilityLabel as string;

  it('opens on the property, as a tap on its row does', async () => {
    await openEditor('admin', {
      boundary: propertyLinePolygon(SQUARE),
      opening: { kind: 'property' },
    });
    await waitFor(() => expect(pillTitle()).toBe(drawTitle(DRAW_SUBJECTS.property)));
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
  });

  it('opens on a new stand with Put at the cross, as Add stand does', async () => {
    await openEditor('admin', { opening: { kind: 'stand' } });
    await mapReady();
    await waitFor(() => expect(pillTitle()).toBe(standEditTitle(newStand())));
    expect(screen.getByLabelText(PUT_AT_CROSS)).toBeTruthy();
  });

  it('opens on a saved area by its name, as a tap on it does', async () => {
    await openEditor('admin', { zones: [PLOT], opening: { kind: 'zone', name: PLOT.name } });
    await waitFor(() => expect(pillTitle()).toBe(drawTitle(DRAW_SUBJECTS.zone)));
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
  });

  it('stays at rest with no opening, and for a member opens nothing', async () => {
    await openEditor('member', { opening: { kind: 'property' } });
    expect(await screen.findByText(editCopy.adminsOnly)).toBeTruthy();
    expect(screen.queryByTestId('edit-pill')).toBeNull();
  });
});

const LINE = propertyLinePolygon(SQUARE);
/** The view the editor's camera first rendered with. */
const opened = () =>
  fakeCamera.rendered.mock.calls.find((call) => call[0].initialViewState)![0].initialViewState as {
    bounds?: unknown;
    center?: unknown;
    zoom?: unknown;
  };
const mapStyle = () =>
  screen.getByTestId('map').props.mapStyle as {
    sources: Record<string, unknown>;
    layers: { id: string }[];
  };
const realFetch = global.fetch;
/** The public search services, answering as `answers` says; their requests are recorded. */
function services(answers: PlaceSearchAnswers) {
  const stand = placeSearchFetch(answers);
  global.fetch = jest.fn(stand.fetch) as unknown as typeof fetch;
  return stand.calls;
}

/**
 * The hooks every 'finding the land (UAT 2026-12-05: "How am I supposed to find my land on
 * this?")' group runs.
 */
function findingLandHooks() {
  beforeEach(() => {
    fakeCamera.rendered.mockClear();
    fakeCamera.fitBounds.mockClear();
    fakeCamera.flyTo.mockClear();
  });
  afterEach(() => {
    global.fetch = realFetch;
  });
}

describe('finding the land (UAT 2026-12-05: "How am I supposed to find my land on this?")', () => {
  findingLandHooks();

  it("opens on the club's ground with no fix: its property line", async () => {
    await openEditor('admin', { boundary: LINE });
    await screen.findByTestId('map');
    expect(opened().bounds).toEqual(polygonBounds(LINE));
    expect(screen.queryByText(FIND_YOUR_LAND.title)).toBeNull();
  });

  it('opens on the property line even with a fix, as the web club map does (UI Director 2026-12-06)', async () => {
    fakeYourLocation.position = { lat: 32.84, lon: -83.63 };
    await openEditor('admin', { boundary: LINE });
    await screen.findByTestId('map');
    expect(opened().bounds).toEqual(polygonBounds(LINE));
    expect(fakeCamera.flyTo).not.toHaveBeenCalled();
  });

  it('opens on you when there is no ground and location is already allowed with a fix', async () => {
    fakeYourLocation.position = { lat: 32.84, lon: -83.63 };
    await openEditor('admin', { stands: [] });
    await screen.findByTestId('map');
    expect(opened()).toEqual({ center: [-83.63, 32.84], zoom: CENTER_ON_ME_ZOOM });
    expect(fakeYourLocation.locate).not.toHaveBeenCalled(); // it never asks
  });

  // UI review 2026-12-08: Find me moved the map but drew no one there.
  it('draws your dot, in its accuracy ring, where the phone found you', async () => {
    fakeYourLocation.position = { lat: 32.84, lon: -83.63 };
    fakeYourLocation.accuracy = 20;
    await openEditor('admin', { boundary: LINE });
    await screen.findByTestId('map');
    expect(screen.getByLabelText(yourAccessibilityLabel(false))).toBeTruthy();
    expect(screen.getByTestId('layer:your-accuracy-fill')).toBeTruthy();
  });
});

describe('finding the land (UAT 2026-12-05: "How am I supposed to find my land on this?")', () => {
  findingLandHooks();

  it('asks to find the land with no ground and no fix, never the whole US in silence', async () => {
    await openEditor('admin', { stands: [] });
    await screen.findByTestId('map');
    expect(opened()).toEqual(REGION_START);
    expect(screen.getByText(FIND_YOUR_LAND.title)).toBeTruthy();
    expect(screen.getByText(FIND_YOUR_LAND.line)).toBeTruthy();
    expect(screen.getByLabelText(PLACE_SEARCH_WORDS.field)).toBeTruthy();
    // Use my location asks (the first time) and flies there.
    fakeYourLocation.locate.mockResolvedValue({ lat: MACON_GA.lat, lon: MACON_GA.lon });
    await fireEvent.press(screen.getByText(FIND_YOUR_LAND.useLocation));
    await waitFor(() =>
      expect(fakeCamera.flyTo).toHaveBeenCalledWith({
        center: [MACON_GA.lon, MACON_GA.lat],
        zoom: CENTER_ON_ME_ZOOM,
        ...MAP_RESET_CAMERA,
      }),
    );
    expect(screen.queryByText(FIND_YOUR_LAND.title)).toBeNull();
  });

  it('says so when location gives nothing, and Close puts it away', async () => {
    await openEditor('admin', { stands: [] });
    await fireEvent.press(await screen.findByText(FIND_YOUR_LAND.useLocation));
    expect(await screen.findByText(FIND_YOUR_LAND.noLocation)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(FIND_YOUR_LAND.dismiss));
    expect(screen.queryByText(FIND_YOUR_LAND.title)).toBeNull();
    // Search for a place, at rest, opens it again (without Use my location).
    await fireEvent.press(screen.getByLabelText(SEARCH_CONTROL));
    expect(
      screen.getByText(PLACE_SEARCH_WORDS.label, { includeHiddenElements: true }),
    ).toBeTruthy();
  });
});

describe('finding the land (UAT 2026-12-05: "How am I supposed to find my land on this?")', () => {
  findingLandHooks();

  it('searches public services from the phone, lists what it found and flies to a pick', async () => {
    const calls = services({
      gnis: [MACON_GA],
      counties: [BIBB_COUNTY],
    });
    await openEditor('admin', { stands: [] });
    await fireEvent.changeText(await screen.findByLabelText(PLACE_SEARCH_WORDS.field), 'Macon');
    await fireEvent.press(screen.getByLabelText(PLACE_SEARCH_WORDS.submit));
    expect(await screen.findByText('Macon')).toBeTruthy();
    expect(screen.getByText('Bibb County, GA')).toBeTruthy();
    expect(screen.getByText('Bibb County')).toBeTruthy();
    // Public USGS services only: never the club API.
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((url) => url.startsWith('https://carto.nationalmap.gov/'))).toBe(true);
    await fireEvent.press(screen.getByText('Macon'));
    expect(fakeCamera.flyTo).toHaveBeenCalledWith({
      center: [MACON_GA.lon, MACON_GA.lat],
      zoom: PLACE_TILE_ZOOM.place - TILE_ZOOM_OFFSET,
      ...MAP_RESET_CAMERA,
    });
    expect(screen.queryByTestId('place-search')).toBeNull();
    // A county fills the map.
    await fireEvent.press(screen.getByLabelText(SEARCH_CONTROL));
    await fireEvent.changeText(screen.getByLabelText(PLACE_SEARCH_WORDS.field), 'Bibb County');
    await fireEvent.press(screen.getByLabelText(PLACE_SEARCH_WORDS.submit));
    await fireEvent.press(await screen.findByText('Bibb County'));
    expect(fakeCamera.fitBounds.mock.calls.at(-1)![0]).toEqual(BIBB_COUNTY.bounds);
  });

  it('says search needs signal offline, and when nothing was found', async () => {
    services({ offline: true });
    await openEditor('admin', { stands: [] });
    const field = await screen.findByLabelText(PLACE_SEARCH_WORDS.field);
    await fireEvent.changeText(field, 'Macon');
    await fireEvent.press(screen.getByLabelText(PLACE_SEARCH_WORDS.submit));
    expect(await screen.findByText(PLACE_SEARCH_WORDS.offline)).toBeTruthy();
    services({});
    await fireEvent.press(screen.getByLabelText(PLACE_SEARCH_WORDS.submit));
    expect(await screen.findByText(PLACE_SEARCH_WORDS.none('Macon'))).toBeTruthy();
  });
});

describe('finding the land (UAT 2026-12-05: "How am I supposed to find my land on this?")', () => {
  findingLandHooks();

  it('opens on Hybrid with place names, and offers the shared layer picker', async () => {
    await openEditor('admin', { boundary: LINE });
    await screen.findByTestId('map');
    // Hunt Hybrid: the aerial with the state and county lines and the names of places over it.
    expect(Object.keys(mapStyle().sources)).toContain(BASEMAPS.aerial.source);
    expect(mapStyle().layers.map((l: { id: string }) => l.id)).toContain('labels-place');
    await fireEvent.press(screen.getByLabelText(CONTROL_LABELS.layers));
    const hybrid = screen.getByLabelText(BASEMAP_LAYERS.hybrid.label);
    expect(hybrid.props.accessibilityState).toMatchObject({ selected: true });
    // The editor always draws its stands and zones, and has no hunters or wind.
    expect(screen.getByText('Places and boundaries')).toBeTruthy();
    expect(screen.queryByText('Hunters checked in')).toBeNull();
    expect(screen.queryByText('Wind and your scent')).toBeNull();
    await fireEvent.press(screen.getByLabelText(BASEMAP_LAYERS.topo.label));
    expect(Object.keys(mapStyle().sources)).not.toContain(BASEMAPS.aerial.source);
    // Reset to default is the club map's Hybrid.
    await fireEvent.press(screen.getByText(RESET_LAYERS));
    expect(Object.keys(mapStyle().sources)).toContain(BASEMAPS.aerial.source);
    expect(CLUB_MAP_LAYER_CHOICES.basemap).toBe('hybrid');
  });

  it('resets to the ground with Find me / Reset, north up and flat', async () => {
    await openEditor('admin', { boundary: LINE });
    await screen.findByTestId('map');
    fakeCamera.fitBounds.mockClear();
    await fireEvent.press(screen.getByLabelText(CONTROL_LABELS.reset));
    const [bounds, options] = fakeCamera.fitBounds.mock.calls.at(-1)!;
    expect(bounds).toEqual(polygonBounds(LINE));
    expect(options).toMatchObject(MAP_RESET_CAMERA);
    // With no fix it then looks for you, as Find me did.
    expect(fakeYourLocation.locate).toHaveBeenCalled();
  });

  it('hides its icon group while editing, as the web does', async () => {
    await openEditor('admin', { boundary: LINE });
    expect(await screen.findByLabelText(CONTROL_LABELS.layers)).toBeTruthy();
    await fromMenu(EDIT_MENU.addStand);
    expect(screen.queryByLabelText(CONTROL_LABELS.layers)).toBeNull();
  });
});
