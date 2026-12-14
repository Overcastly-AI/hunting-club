// The Map tab's chrome at rest and on the move: the coverage budget (25% of the map at rest),
// auto-hide, the shapes shown from a chat and the Not saved line, on a 390 x 844 phone.
import {
  zoneOutline,
  formatCoverage,
  mapChrome,
  measureCoverage,
  sharedMark,
} from '@huntclub/design';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { chatStore } from '../../chat/chatStore';
import { shapeOverlay } from '../../chat/shapeOverlay';
import { hitHeight } from '../../test-utils/a11yAudit';
import { CREEK_ROUTE, DALE_ROUTE_ITEM } from '../../test-utils/chatFixtures';
import { fakeCamera } from '../../test-utils/fakeMapLibre';
import {
  layout,
  byId,
  pillRect,
  stackRect,
  footerRect,
  sheetRect,
  coverage,
  coverageTable,
} from '../../test-utils/mapChromeRects';
import { GROUND } from '../../test-utils/mapFixtures';
import { savedMaps } from '../../test-utils/mapScreenModules';
import {
  SAVED,
  heard,
  showMap,
  region,
  map,
  swipe,
  mapScreenHooks,
} from '../../test-utils/showMap';
import { nodeStyle as flat } from '../../test-utils/styles';
import { sizes } from '../../theme';
import { DOWNLOAD_THIS_AREA } from '../components/DownloadAreaSheet';
import { NOT_SAVED } from '../components/NotSavedHint';
import { boundsAround } from '../geo';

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

/** Measured in each state, for the PR's coverage table. */
const measured = coverageTable();

describe('the coverage budget (25% of the map at rest)', () => {
  it.each([
    ['at rest', {}],
    ['checked in', { checkedIn: true }],
    ['quiet mesh', { mesh: heard(15) }],
    ['with the property line and zones', { ground: GROUND }],
  ] as const)('%s', async (state, options) => {
    await showMap(options);
    const report = coverage();
    measured[state] = formatCoverage(report.fraction);
    expect(report.budget).toBe(mapChrome.budget.phone);
    expect(report.withinBudget).toBe(true);
  });

  it('sheet back at peek after opening it', async () => {
    await showMap();
    await swipe('increment');
    const half = coverage();
    measured['sheet half (not budgeted)'] = formatCoverage(half.fraction);
    expect(half.withinBudget).toBe(false);
    await swipe('decrement');
    const report = coverage();
    measured['sheet at peek'] = formatCoverage(report.fraction);
    expect(report.withinBudget).toBe(true);
  });

  it('turned (the compass turns with it)', async () => {
    await showMap();
    await fireEvent(map(), 'regionDidChange', region({ bearing: 40 }));
    const report = coverage();
    measured['map turned, compass shown'] = formatCoverage(report.fraction);
    expect(report.withinBudget).toBe(true);
  });

  it('counts the pieces it should: a wider pill would break it', async () => {
    await showMap();
    const at = coverage().fraction;
    const wide = measureCoverage(
      layout.map,
      [{ ...pillRect(), width: 300, height: 48 * 4 }, stackRect(), footerRect(), sheetRect()],
      layout.screen.width,
    );
    expect(wide.fraction).toBeGreaterThan(at);
    expect(wide.withinBudget).toBe(false);
  });
});

describe('auto-hide', () => {
  const opacity = (id: string) => flat(byId(id)).opacity;

  it('fades the pill, stack and footer while the hunter moves the map, never the sheet', async () => {
    await showMap();
    jest.useFakeTimers();
    await fireEvent(map(), 'regionWillChange', region());
    for (const id of ['map-chrome-pill', 'map-chrome-stack', 'map-chrome-footer']) {
      expect(opacity(id)).toBe(0);
    }
    expect(screen.getByRole('button', { name: 'Check In' })).toBeTruthy();
    await fireEvent(map(), 'regionDidChange', region());
    await act(() => jest.advanceTimersByTime(mapChrome.autoHide.idleMs - 1));
    expect(opacity('map-chrome-pill')).toBe(0);
    await act(() => jest.advanceTimersByTime(1));
    expect(opacity('map-chrome-pill')).toBe(1);
    // A tap brings it back at once.
    await fireEvent(map(), 'regionWillChange', region());
    expect(opacity('map-chrome-stack')).toBe(0);
    await fireEvent.press(map());
    expect(opacity('map-chrome-stack')).toBe(1);
  });

  it('does not hide for a camera move the hunter did not make (Find me)', async () => {
    await showMap();
    await fireEvent(map(), 'regionWillChange', region({ userInteraction: false }));
    expect(opacity('map-chrome-pill')).toBe(1);
  });

  it('stays pinned while the mesh is quiet', async () => {
    await showMap({ mesh: heard(15) });
    await fireEvent(map(), 'regionWillChange', region());
    expect(opacity('map-chrome-pill')).toBe(1);
  });
});

describe('shapes from a direct chat', () => {
  const route = DALE_ROUTE_ITEM;
  const dale = route.conversation;
  beforeAll(() => chatStore.add(route));
  afterEach(() => act(() => shapeOverlay.hide()));

  it('are not on the map until Show on map', async () => {
    await showMap();
    expect(screen.queryByTestId('source:chat-shapes', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId('shape-overlay')).toBeNull();
  });

  it('show in the shared pink, say whose chat they are from, fit the map, and Hide', async () => {
    await showMap();
    fakeCamera.fitBounds.mockClear();
    await act(() => shapeOverlay.show({ conversation: dale, name: 'Dale', focus: route.id }));

    const line = byId('layer:chat-shapes-line');
    expect(line.props.paint).toEqual(
      expect.objectContaining({ 'line-color': sharedMark.color, 'line-width': sharedMark.width }),
    );
    expect(byId('layer:chat-shapes-halo').props.paint['line-color']).toBe(sharedMark.halo.color);
    // Never one of the club's own layers.
    expect(line.props.paint['line-color']).not.toBe(zoneOutline.color);
    expect(screen.getByText('Drag out this way')).toBeTruthy();

    const [bounds] = fakeCamera.fitBounds.mock.calls.at(-1)!;
    expect(bounds).toEqual(boundsAround(CREEK_ROUTE.points));

    const banner = screen.getByTestId('shape-overlay');
    expect(within(banner).getByText('From chat with Dale')).toBeTruthy();
    // The plate is map chrome: held to the budget with the rest.
    const report = coverage();
    measured['shapes from a chat, From chat with Dale'] = formatCoverage(report.fraction);
    expect(report.withinBudget).toBe(true);
    const hide = within(banner).getByRole('button', { name: 'Hide shapes from chat with Dale' });
    expect(hitHeight(hide)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    await fireEvent.press(hide);
    expect(screen.queryByTestId('shape-overlay')).toBeNull();
    expect(screen.queryByTestId('source:chat-shapes', { includeHiddenElements: true })).toBeNull();
  });
});

describe('Not saved for no-signal use', () => {
  const hint = () => screen.queryByRole('button', { name: `${NOT_SAVED}. ${DOWNLOAD_THIS_AREA}` });

  it('shows over the footer line where nothing saved covers the map, and opens Download this area', async () => {
    await showMap();
    expect(hint()).toBeTruthy();
    expect(hitHeight(hint()!)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    const report = coverage();
    measured['zone not saved, its line shown'] = formatCoverage(report.fraction);
    expect(report.withinBudget).toBe(true);
    // The line's own words, then the sheet's title once it opens.
    expect(screen.getAllByText(DOWNLOAD_THIS_AREA)).toHaveLength(1);
    await fireEvent.press(hint()!);
    expect(await screen.findAllByText(DOWNLOAD_THIS_AREA)).toHaveLength(2);
  });

  it('hides where a saved area covers the map, or zoomed out past one zone', async () => {
    savedMaps.packs = [SAVED];
    await showMap();
    expect(hint()).toBeNull();
    savedMaps.packs = [{ ...SAVED, status: 'downloading', downloadedAt: null }];
    await fireEvent(map(), 'regionDidChange', region({ center: [-77.86, 40.8] }));
    expect(hint()).toBeTruthy();
    await fireEvent(map(), 'regionDidChange', region({ zoom: 9 }));
    expect(hint()).toBeNull();
  });
});
