// Where the Map tab's camera goes: Fit property, Reset the map (Find me) and where the map opens.
import { sheetPeek, FOOTER_ROW, PILL_BOTTOM } from '@huntclub/design';
import { MAP_RESET_CAMERA, polygonBounds } from '@huntclub/shared';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { hitHeight } from '../../test-utils/a11yAudit';
import { fakeCamera } from '../../test-utils/fakeMapLibre';
import { fakeYourLocation } from '../../test-utils/fakeYourLocation';
import { YOUR_FIX, HOME_LINE, GROUND } from '../../test-utils/mapFixtures';
import { savedMaps } from '../../test-utils/mapScreenModules';
import { SAVED, partyRadio, showMap, region, map, mapScreenHooks } from '../../test-utils/showMap';
import { sizes, spacing } from '../../theme';
import { CONTROL_LABELS, CONTROL_SHORT_LABELS, RESET_HINT } from '../components/MapControls';
import { CENTER_ON_ME_ZOOM } from '../geo';
import { REGION_START } from '../useMapOpening';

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

describe('Fit property', () => {
  it('frames the property in the open map: under the pill, above the sheet and its footer line', async () => {
    await showMap();
    await fireEvent.press(await screen.findByRole('button', { name: CONTROL_LABELS.fitProperty }));
    const { fakeCamera } = jest.requireActual('../../test-utils/fakeMapLibre');
    const [, options] = fakeCamera.fitBounds.mock.calls.at(-1);
    const pillBottom = PILL_BOTTOM;
    expect(options.padding.top).toBeGreaterThan(pillBottom);
    // The sheet at its peek, and the footer line's row above it.
    expect(options.padding.bottom).toBe(sheetPeek('app') + FOOTER_ROW);
    expect(options.padding.right).toBeGreaterThanOrEqual(spacing.xl);
  });
});

const reset = () => screen.getByRole('button', { name: CONTROL_LABELS.reset });
const clearCamera = () => {
  fakeCamera.flyTo.mockClear();
  fakeCamera.fitBounds.mockClear();
  fakeCamera.easeTo.mockClear();
};

describe('Reset the map', () => {
  it('is Find me, says what it does, shows its name, and is a 48 px target', async () => {
    await showMap();
    expect(reset().props.accessibilityHint).toBe(RESET_HINT);
    expect(hitHeight(reset())).toBeGreaterThanOrEqual(sizes.minTapTarget);
    // One Find me (the reset), its name drawn under its crosshair.
    expect(screen.getAllByRole('button', { name: /^Find me$/ })).toHaveLength(1);
    expect(
      within(reset()).getByText(CONTROL_SHORT_LABELS.reset, { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('centres on you, north up and flat, with a fix', async () => {
    await showMap({ ground: GROUND });
    clearCamera();
    await fireEvent.press(reset());
    expect(fakeCamera.flyTo).toHaveBeenCalledWith({
      center: [YOUR_FIX.lon, YOUR_FIX.lat],
      zoom: CENTER_ON_ME_ZOOM,
      ...MAP_RESET_CAMERA,
    });
    expect(fakeYourLocation.locate).not.toHaveBeenCalled();
  });

  it("frames the club's ground with no fix, then moves to you when one comes in", async () => {
    fakeYourLocation.position = null;
    const found = { lat: 40.799, lon: -77.861 };
    fakeYourLocation.locate.mockResolvedValue(found);
    await showMap({ ground: GROUND });
    clearCamera();
    await fireEvent.press(reset());
    const [bounds, options] = fakeCamera.fitBounds.mock.calls.at(-1);
    expect(bounds).toEqual(polygonBounds(HOME_LINE));
    expect(options).toMatchObject(MAP_RESET_CAMERA);
    expect(fakeYourLocation.locate).toHaveBeenCalled();
    expect(fakeCamera.flyTo).toHaveBeenCalledWith({
      center: [found.lon, found.lat],
      zoom: CENTER_ON_ME_ZOOM,
      ...MAP_RESET_CAMERA,
    });
  });

  it('offers no Fit property with no club ground (a free party)', async () => {
    await showMap({ radio: partyRadio() });
    expect(screen.queryByRole('button', { name: CONTROL_LABELS.fitProperty })).toBeNull();
  });
});

describe('Reset the map', () => {
  it('frames the map saved last with no fix and no ground (a free party)', async () => {
    fakeYourLocation.position = null;
    savedMaps.packs = [SAVED];
    await showMap({ radio: partyRadio() });
    clearCamera();
    await fireEvent.press(reset());
    const [bounds, options] = fakeCamera.fitBounds.mock.calls.at(-1);
    expect(bounds).toEqual(SAVED.bounds);
    expect(options).toMatchObject(MAP_RESET_CAMERA);
    expect(fakeCamera.flyTo).not.toHaveBeenCalled();
  });

  it('turns north up and flat where it is with nothing to centre on', async () => {
    fakeYourLocation.position = null;
    await showMap({ radio: partyRadio() });
    await fireEvent(map(), 'regionDidChange', region({ bearing: 120, center: [-77.85, 40.81] }));
    clearCamera();
    await fireEvent.press(reset());
    expect(fakeCamera.easeTo).toHaveBeenCalledWith({
      center: [-77.85, 40.81],
      ...MAP_RESET_CAMERA,
    });
    expect(fakeCamera.fitBounds).not.toHaveBeenCalled();
  });
});

/** Forgets the camera's moves and the view it first rendered with. */
const clearOpening = () => {
  fakeCamera.flyTo.mockClear();
  fakeCamera.fitBounds.mockClear();
  fakeCamera.rendered.mockClear();
};
/** The view the map's camera first rendered with. */
const opened = () =>
  fakeCamera.rendered.mock.calls[0]![0].initialViewState as {
    bounds?: unknown;
    center?: unknown;
    zoom?: unknown;
  };

describe('where the map opens (no view asked for)', () => {
  beforeEach(clearOpening);

  it('on you with a fix, over the club ground and saved areas, without asking', async () => {
    savedMaps.packs = [SAVED];
    await showMap({ ground: GROUND, initialView: null });
    expect(opened()).toEqual({ center: [YOUR_FIX.lon, YOUR_FIX.lat], zoom: CENTER_ON_ME_ZOOM });
    expect(fakeCamera.flyTo).toHaveBeenCalledWith({
      center: [YOUR_FIX.lon, YOUR_FIX.lat],
      zoom: CENTER_ON_ME_ZOOM,
      ...MAP_RESET_CAMERA,
    });
    expect(fakeCamera.fitBounds).not.toHaveBeenCalled();
    expect(fakeYourLocation.locate).not.toHaveBeenCalled();
  });

  it("on the club's ground with no fix", async () => {
    fakeYourLocation.position = null;
    savedMaps.packs = [SAVED];
    await showMap({ ground: GROUND, initialView: null });
    expect(opened().bounds).toEqual(polygonBounds(HOME_LINE));
    expect(fakeCamera.fitBounds.mock.calls.at(-1)[0]).toEqual(polygonBounds(HOME_LINE));
    expect(fakeCamera.flyTo).not.toHaveBeenCalled();
  });

  it('on the zone saved last for a free party with no fix (never the whole US)', async () => {
    fakeYourLocation.position = null;
    savedMaps.packs = [SAVED];
    await showMap({ radio: partyRadio(), initialView: null });
    expect(opened().bounds).toEqual(SAVED.bounds);
    const [bounds, options] = fakeCamera.fitBounds.mock.calls.at(-1);
    expect(bounds).toEqual(SAVED.bounds);
    expect(options).toMatchObject({ duration: 0, ...MAP_RESET_CAMERA });
  });
});

describe('where the map opens (no view asked for)', () => {
  beforeEach(clearOpening);

  it("on the phone's region with nothing known (never the whole US), and flies to the first fix", async () => {
    fakeYourLocation.position = null;
    await showMap({ radio: partyRadio(), initialView: null });
    expect(opened()).toEqual(REGION_START);
    expect(fakeCamera.fitBounds).not.toHaveBeenCalled();
    expect(fakeCamera.flyTo).not.toHaveBeenCalled();
    // Location already allowed: the fix comes in with no tap.
    fakeYourLocation.position = YOUR_FIX;
    await fireEvent(map(), 'regionDidChange', region({ userInteraction: false }));
    expect(fakeCamera.flyTo).toHaveBeenCalledWith({
      center: [YOUR_FIX.lon, YOUR_FIX.lat],
      zoom: CENTER_ON_ME_ZOOM,
      ...MAP_RESET_CAMERA,
    });
  });

  it('stays where the hunter moved it when a fix comes in later', async () => {
    fakeYourLocation.position = null;
    await showMap({ radio: partyRadio(), initialView: null });
    await fireEvent(map(), 'regionWillChange', region());
    fakeYourLocation.position = YOUR_FIX;
    await fireEvent(map(), 'regionDidChange', region());
    expect(fakeCamera.flyTo).not.toHaveBeenCalled();
  });
});
