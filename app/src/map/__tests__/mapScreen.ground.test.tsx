// The club's ground on the Map tab (every member, read only, offline): the property line in the
// web's boundary style, and the zones dotted with their names placed by the shared rule.
import { zoneOutline, mapPictures, mapChrome, type SheetDetent } from '@huntclub/design';
import {
  EDIT_MENU,
  edgeDashes,
  OPACITY_STEP_VALUES,
  polygonBounds,
  propertyLinePolygon,
} from '@huntclub/shared';
import { propertyLineLayers, ZONE_OCCUPIED_PROP } from '@huntclub/shared/clubLayers';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { SCREENSHOT_DM, SCREENSHOT_GROUND } from '../../screenshot/sample';
import { SCREENSHOT_ZONE_ONLY, screenshotZoneOnlyMapData } from '../../screenshot/sampleRadio';
import { MAP_SHOTS } from '../../screenshot/shotStates';
import { standInCheckIn } from '../../screenshot/standIns';
import { byId } from '../../test-utils/mapChromeRects';
import { NOW, HOME_LINE, GROUND } from '../../test-utils/mapFixtures';
import { showMap, region, map, swipe, mapScreenHooks } from '../../test-utils/showMap';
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

const paint = (id: string) => byId(`layer:${id}`).props.paint as Record<string, unknown>;
/** The zones' layers as the map stacks them, bottom first. */
const zoneLayers = () =>
  screen
    .getAllByTestId(/^layer:club-zones-/, { includeHiddenElements: true })
    .map((layer) => layer.props as { testID: string; type: string; layout?: object });

/** The property line's layers as the map stacks them, bottom first. */
const lineLayers = () =>
  screen
    .getAllByTestId(/^layer:club-line-/, { includeHiddenElements: true })
    .map((layer) => layer.props.testID as string);

describe("the club's property line and zones", () => {
  it('draws the line as the web does: the shared paint, bright over its whole dark casing', async () => {
    await showMap({ ground: GROUND });
    const [casing, stroke] = propertyLineLayers('club-line', mapPictures.dark.line);
    expect(lineLayers()).toEqual(['layer:club-line-casing', 'layer:club-line-stroke']);
    expect(paint('club-line-casing')).toEqual(casing!.paint);
    expect(paint('club-line-stroke')).toEqual(stroke!.paint);
  });
});

describe("the club's property line and zones", () => {
  it('draws the zones as dashes over a light halo, and names them from the label zoom', async () => {
    await showMap({ ground: GROUND });
    // The dashes over the halo over the wash: under the halo they would not show.
    expect(zoneLayers().map((layer) => [layer.testID, layer.type])).toEqual([
      ['layer:club-zones-wash', 'fill'],
      ['layer:club-zones-halo', 'line'],
      ['layer:club-zones-dashes', 'line'],
    ]);
    // Dashes cut into geometry along each edge (edgeDashes) and drawn as a plain line, never a
    // line-dasharray or icons (neither drew on Android); each zoom shows the dashes laid for it.
    expect(byId('layer:club-zones-dashes').props.filter).toEqual([
      'all',
      ['>=', ['zoom'], ['get', 'minZoom']],
      ['<', ['zoom'], ['get', 'maxZoom']],
    ]);
    expect(paint('club-zones-dashes')).toEqual({
      'line-color': zoneOutline.color,
      'line-width': zoneOutline.width,
    });
    const outlines = byId('source:club-zones').props.data as GeoJSON.FeatureCollection;
    expect(outlines.features).toHaveLength(GROUND.zones.length);
    expect(byId('source:club-zones-dashes').props.data).toEqual({
      type: 'FeatureCollection',
      features: edgeDashes(
        outlines.features.map((zone) => zone.geometry as GeoJSON.Polygon),
        { dash: zoneOutline.dash, gap: zoneOutline.gap, zooms: zoneOutline.dashZooms },
      ),
    });
    for (const layer of zoneLayers()) expect(JSON.stringify(layer)).not.toMatch(/dasharray|icon/);
    expect(paint('club-zones-halo')).toEqual({
      'line-color': zoneOutline.halo.color,
      'line-width': zoneOutline.halo.width,
      'line-opacity': zoneOutline.halo.opacity,
    });
    // Wider than the dashes, so the halo shows either side of them.
    expect(zoneOutline.halo.width).toBeGreaterThan(zoneOutline.width);
    expect(paint('club-zones-wash')).toEqual({
      'fill-color': zoneOutline.color,
      'fill-opacity': zoneOutline.fillOpacity,
    });
    expect(screen.queryByTestId('zone-label')).toBeNull();
    await fireEvent(map(), 'regionDidChange', region({ zoom: mapChrome.labels.minZoom + 1 }));
    // The zone's name, and the property's with its acreage.
    const [zoneName, propertyName] = screen.getAllByTestId('zone-label');
    expect(zoneName).toHaveTextContent(/^(North 40)+$/);
    // (cut to the label's width where it runs long, the name first).
    expect(propertyName).toHaveTextContent(/^Home Farm · [\d,]+/);
  });
});

describe("the club's property line and zones", () => {
  it('gives a member nothing to edit: names take no taps, and no Add or Edit anywhere', async () => {
    await showMap({ ground: GROUND });
    await fireEvent(map(), 'regionDidChange', region({ zoom: mapChrome.labels.minZoom + 1 }));
    expect(screen.getAllByTestId('zone-label')[0]!.props.pointerEvents).toBe('none');
    // The property's name only picks it for Fit property: never an editor.
    expect(
      screen
        .queryAllByTestId('zone-button', { includeHiddenElements: true })
        .map((b) => b.props.accessibilityLabel),
    ).toEqual(['Fit Home Farm']);
    const hidden = { includeHiddenElements: true };
    expect(screen.queryByLabelText(EDIT_MENU.open.name, hidden)).toBeNull();
    expect(screen.queryByText(EDIT_MENU.addZone, hidden)).toBeNull();
    expect(screen.queryByLabelText(EDIT_MENU.edit('North 40'), hidden)).toBeNull();
    expect(screen.queryAllByTestId('corner', hidden)).toEqual([]);
  });

  it("draws them in the chosen style's theme: Red light's reds in the dark app", async () => {
    await showMap({ ground: GROUND });
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Red light' }));
    const [casing, stroke] = propertyLineLayers('club-line', mapPictures.red.line);
    expect(paint('club-line-casing')).toEqual(casing!.paint);
    expect(paint('club-line-stroke')).toEqual(stroke!.paint);
    expect(paint('club-zones-dashes')).toMatchObject({
      'line-color': mapPictures.red.zone.color,
    });
    expect(mapPictures.red.line).not.toEqual(mapPictures.dark.line);
  });

  it('on Topo draws the line the same, and the zones over their whole halo', async () => {
    await showMap({ ground: GROUND, theme: 'light' });
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Topo' }));
    const [casing, stroke] = propertyLineLayers('club-line', mapPictures.light.line);
    expect(paint('club-line-casing')).toEqual(casing!.paint);
    expect(paint('club-line-stroke')).toEqual(stroke!.paint);
    expect(paint('club-zones-dashes')).toMatchObject({ 'line-color': zoneOutline.color });
    expect(paint('club-zones-halo')).toMatchObject({
      'line-opacity': zoneOutline.onLight.haloOpacity,
    });
    // And back: the same two layers (TestFlight 2026-12-06: a halo coming and going renamed the
    // stroke's layer).
    await fireEvent.press(screen.getByRole('button', { name: 'Aerial' }));
    expect(lineLayers()).toEqual(['layer:club-line-casing', 'layer:club-line-stroke']);
    expect(paint('club-line-stroke')).toEqual(stroke!.paint);
  });
});

describe("the club's property line and zones", () => {
  it('Fit property fits every property, or the one whose name was tapped', async () => {
    const EAST_LINE = propertyLinePolygon([
      [-77.854, 40.804],
      [-77.844, 40.804],
      [-77.844, 40.796],
      [-77.854, 40.796],
    ]);
    const east = { id: 'east', name: 'Pine Lease', boundary: EAST_LINE, synced: true };
    await showMap({ ground: { ...GROUND, properties: [...GROUND.properties, east] } });
    const { fakeCamera } = jest.requireActual('../../test-utils/fakeMapLibre');
    const fit = () => screen.getByRole('button', { name: CONTROL_LABELS.fitProperty });
    const fitted = () => fakeCamera.fitBounds.mock.calls.at(-1)[0];
    // Both lines drawn in the one layer.
    expect(byId('layer:club-line-stroke')).toBeTruthy();
    await fireEvent.press(fit());
    expect(fitted()).toEqual([-77.866, 40.796, -77.844, 40.804]);
    // A tap on a property's name picks it: the map fits it, and so does Fit property.
    await fireEvent(map(), 'regionDidChange', region({ zoom: mapChrome.labels.minZoom + 1 }));
    fakeCamera.fitBounds.mockClear();
    await fireEvent.press(screen.getByLabelText('Fit Pine Lease'));
    expect(fitted()).toEqual(polygonBounds(EAST_LINE));
    await fireEvent.press(fit());
    expect(fitted()).toEqual(polygonBounds(EAST_LINE));
    // Tapped again: all of them.
    await fireEvent.press(screen.getByLabelText('Pine Lease, selected. Show all properties'));
    await fireEvent.press(fit());
    expect(fitted()).toEqual([-77.866, 40.796, -77.844, 40.804]);
  });

  it('offers the zones switch, and Fit property frames the property line', async () => {
    await showMap({ ground: GROUND });
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
    expect(await screen.findByRole('switch', { name: 'Club zones' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('switch', { name: 'Club zones' }));
    expect(
      screen.queryByTestId('layer:club-zones-dashes', { includeHiddenElements: true }),
    ).toBeNull();
    expect(byId('layer:club-line-stroke')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.fitProperty }));
    const { fakeCamera } = jest.requireActual('../../test-utils/fakeMapLibre');
    expect(fakeCamera.fitBounds.mock.calls.at(-1)[0]).toEqual(polygonBounds(HOME_LINE));
  });
});

describe("the club's property line and zones", () => {
  it('fades the zones with the opacity steps of an overlay that is on', async () => {
    await showMap({ ground: GROUND });
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
    // On by default, so its Low, Medium, Full show under its row, Full chosen.
    const row = within(await screen.findByTestId('layer-row-areas'));
    expect(row.getByRole('tab', { name: 'Full' })).toHaveProp('accessibilityState', {
      selected: true,
    });
    await fireEvent.press(row.getByRole('tab', { name: 'Low' }));
    expect(paint('club-zones-wash')['fill-opacity']).toBeCloseTo(
      zoneOutline.fillOpacity * OPACITY_STEP_VALUES.low,
    );
    expect(paint('club-zones-dashes')['line-opacity']).toBe(OPACITY_STEP_VALUES.low);
    // Off, the steps go.
    await fireEvent.press(screen.getByRole('switch', { name: 'Club zones' }));
    expect(within(byId('layer-row-areas')).queryByRole('tab', { name: 'Low' })).toBeNull();
  });
});

describe("the club's property line and zones", () => {
  it("draws the screenshot mode's zone-only shot: what the club sees of us, and Dale's zone occupied", async () => {
    // The shot's own stand-ins and sample data, as the screenshot mode puts them under the map.
    const radio = standInCheckIn();
    radio.setCheckedIn(true, 'zone');
    const data = screenshotZoneOnlyMapData(NOW);
    await showMap({
      radio,
      ground: SCREENSHOT_GROUND,
      hunters: data.hunters,
      zoneOnly: data.zoneOnly,
      stands: data.openStands,
    });
    // The words the shot waits for, on the map sheet raised to half (the shot's detent).
    expect(MAP_SHOTS['zone-only'].state.detent).toBe('half');
    await swipe('increment');
    expect(screen.getByText(MAP_SHOTS['zone-only'].onScreen)).toBeTruthy();
    // Dale in Out now by his zone, never as a dot.
    expect(
      screen.getByLabelText(
        new RegExp(`^${SCREENSHOT_DM.name}, ${SCREENSHOT_ZONE_ONLY.hunter.zone}`),
      ),
    ).toBeTruthy();
    // His zone carries the stronger wash.
    const zones = byId('source:club-zones').props.data as GeoJSON.FeatureCollection;
    expect(
      zones.features
        .filter((f) => f.properties?.[ZONE_OCCUPIED_PROP])
        .map((f) => f.properties?.name),
    ).toEqual([SCREENSHOT_ZONE_ONLY.hunter.zone]);
    expect(byId('layer:club-zones-occupied')).toBeTruthy();
  });
});

describe("the club's property line and zones", () => {
  it("frames the zone-only shot's occupied zone above its half sheet, not under it", async () => {
    const { fakeCamera } = jest.requireActual('../../test-utils/fakeMapLibre');
    const { frame, detent } = MAP_SHOTS['zone-only'].state;
    // His zone, whose shading and "Creek Bottom · occupied (Dale B.)" label the shot shows.
    const zone = SCREENSHOT_GROUND.zones.find((z) => z.name === SCREENSHOT_ZONE_ONLY.hunter.zone)!;
    expect(frame).toEqual(polygonBounds(zone.boundary));
    const fitted = async (at: SheetDetent) => {
      fakeCamera.fitBounds.mockClear();
      const { unmount } = await showMap({ ground: SCREENSHOT_GROUND, shot: { frame, detent: at } });
      const [bounds, options] = fakeCamera.fitBounds.mock.calls.at(-1);
      await unmount();
      return { bounds, options };
    };
    const atPeek = await fitted('peek');
    const shot = await fitted(detent);
    expect(shot.bounds).toEqual(frame);
    expect(shot.options.duration).toBe(0);
    // Fitted into the map left open above the raised sheet.
    expect(shot.options.padding.bottom).toBeGreaterThan(atPeek.options.padding.bottom + 100);
  });
});
