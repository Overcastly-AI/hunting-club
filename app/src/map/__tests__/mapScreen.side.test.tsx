// The Map tab on a phone on its side (a short window): the sheet is a side sheet.
import {
  formatCoverage,
  mapChrome,
  MOBILE_TAB_BAR_HEIGHT,
  sheetPeek,
  FOOTER_ROW,
} from '@huntclub/design';
import { polygonBounds, ASK_FOR_A_HAND } from '@huntclub/shared';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { tabBarHeight } from '../../navigation/tabBarLayout';
import { ASK_FOR_A_HAND_SHORT } from '../../safety/wording';
import { fakeYourLocation } from '../../test-utils/fakeYourLocation';
import {
  layout,
  hold,
  num,
  byId,
  pillRect,
  footerRect,
  sheetRect,
  coverage,
  coverageTable,
} from '../../test-utils/mapChromeRects';
import { hunterFixture, openStandFixture, HOME_LINE, GROUND } from '../../test-utils/mapFixtures';
import { UPRIGHT, ON_ITS_SIDE } from '../../test-utils/mapScreenModules';
import { showMap, region, map, swipe, askForHand, mapScreenHooks } from '../../test-utils/showMap';
import { nodeStyle as flat } from '../../test-utils/styles';
import { spacing } from '../../theme';
import { CONTROL_LABELS } from '../components/MapControls';
import { groundPoint } from '../geo';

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

const side = (label: string) =>
  `on its side, ${label} (map ${layout.map.width} x ${layout.map.height})`;

/** The hooks every 'on its side (a short window): the sheet is a side sheet' group runs. */
function sideSheetHooks() {
  beforeAll(() => hold(ON_ITS_SIDE));
  afterAll(() => hold(UPRIGHT));
}

describe('on its side (a short window): the sheet is a side sheet', () => {
  sideSheetHooks();

  it('keeps the budget at rest, the sheet docked bottom left beside the notch', async () => {
    await showMap();
    const sheet = sheetRect();
    expect(sheet.x).toBe(ON_ITS_SIDE.insets.left);
    expect(sheet.width).toBe(mapChrome.sheet.side.width);
    // The footer line sits beside it on the map's bottom, never under it.
    expect(footerRect().x).toBeGreaterThanOrEqual(sheet.x + sheet.width);
    const report = coverage();
    measured[side('at rest')] = formatCoverage(report.fraction);
    expect(report.budget).toBe(mapChrome.budget.phone);
    expect(report.withinBudget).toBe(true);
    // Check In and Ask for a Hand stay in the peek, each 48 px or more.
    expect(screen.getByRole('button', { name: 'Check In' })).toBeTruthy();
  });

  it('keeps the budget checked in', async () => {
    await showMap({ checkedIn: true });
    const report = coverage();
    measured[side('checked in')] = formatCoverage(report.fraction);
    expect(report.withinBudget).toBe(true);
  });

  it('has the short tab bar (48 px over the inset), so the map keeps its height', () => {
    const { bottom } = ON_ITS_SIDE.insets;
    expect(layout.screen.height - layout.scene.height).toBe(MOBILE_TAB_BAR_HEIGHT.short + bottom);
    expect(layout.scene.height).toBeGreaterThan(
      layout.screen.height - tabBarHeight({ fontScale: 1, bottomInset: bottom }),
    );
  });

  it('measures what the shoot measures: the pill and footer boxes hug what they show', async () => {
    await showMap();
    const pill = flat(byId('map-chrome-pill'));
    expect(pill.width).toBeUndefined();
    expect(num(pill.maxWidth)).toBeGreaterThan(mapChrome.pill.maxWidth);
    expect(pillRect().width).toBeLessThanOrEqual(mapChrome.pill.maxWidth);
    expect(flat(byId('map-chrome-footer')).right).toBeUndefined();
    // The card, open, takes the room to the stack's left again.
    await fireEvent.press(screen.getByTestId('map-pill'));
    expect(flat(byId('map-chrome-pill')).width).toBe(pill.maxWidth);
  });
});

describe('on its side (a short window): the sheet is a side sheet', () => {
  sideSheetHooks();

  it('peeks with the status over Check In and Ask for a Hand: under a tenth of the map', async () => {
    await showMap();
    const sheet = sheetRect();
    expect(sheet.height).toBe(sheetPeek('app', true));
    expect(screen.getByText(/Nobody can see you yet/)).toBeTruthy();
    // Check In's word has its row's width (the 851 by 393 room for it is tested with the sheet).
    expect(
      within(screen.getByRole('button', { name: 'Check In' })).getByText('Check In'),
    ).toBeTruthy();
    // Ask for a Hand: at least a 48 square, its gold hand over its word, its name spoken in full.
    const ask = askForHand();
    expect(flat(ask).minHeight).toBe(mapChrome.sheet.actionRow);
    expect(flat(ask).minWidth).toBe(mapChrome.sheet.actionRow);
    expect(within(ask).getByText(ASK_FOR_A_HAND_SHORT)).toBeTruthy();
    expect(ASK_FOR_A_HAND.startsWith(ASK_FOR_A_HAND_SHORT)).toBe(true);
    expect((sheet.width * sheet.height) / (layout.map.width * layout.map.height)).toBeLessThan(
      0.15,
    );
  });
});

describe('on its side (a short window): the sheet is a side sheet', () => {
  sideSheetHooks();

  it("gives way to the sheet: no stand's or hunter's name on it, names above it", async () => {
    const view = { center: { lon: -77.86, lat: 40.8 }, zoom: 16, bearing: 0 };
    const at = (x: number, y: number) => groundPoint({ x, y }, view, layout.scene);
    // On the sheet's peek, bottom left; and in the open map above it.
    const onSheet = at(ON_ITS_SIDE.insets.left + 150, layout.scene.height - 40);
    const above = at(ON_ITS_SIDE.insets.left + 150, 120);
    await showMap({
      stands: [
        { ...openStandFixture, id: 'under', name: 'Creek Stand', position: onSheet },
        { ...openStandFixture, id: 'above', name: 'Ridge Stand', position: above },
      ],
      hunters: [hunterFixture(0, { position: onSheet, place: { kind: 'stand', name: 'Creek' } })],
    });
    await fireEvent(map(), 'regionDidChange', region({ zoom: view.zoom }));
    expect(screen.queryByText('Creek Stand')).toBeNull();
    expect(screen.getByText('Ridge Stand')).toBeTruthy();
    // The hunter on the sheet keeps the ring, not the label.
    expect(
      within(byId('map')).getAllByTestId('freshness-ring', { includeHiddenElements: true }),
    ).toHaveLength(1);
    expect(screen.queryByTestId('hunter-label', { includeHiddenElements: true })).toBeNull();
    // Moved off the sheet (the map centred on them), the same hunter's label shows.
    await fireEvent(
      map(),
      'regionDidChange',
      region({ zoom: view.zoom, center: [onSheet.lon, onSheet.lat] }),
    );
    expect(within(screen.getByTestId('hunter-label')).getByText('Dale')).toBeTruthy();
  });
});

describe('on its side (a short window): the sheet is a side sheet', () => {
  sideSheetHooks();

  it('opens on the property, fitted to the open map beside the sheet', async () => {
    fakeYourLocation.position = null;
    const { fakeCamera } = jest.requireActual('../../test-utils/fakeMapLibre');
    fakeCamera.fitBounds.mockClear();
    await showMap({ ground: GROUND, initialView: null });
    const [bounds, options] = fakeCamera.fitBounds.mock.calls.at(-1);
    expect(bounds).toEqual(polygonBounds(HOME_LINE));
    expect(options.duration).toBe(0);
    // Beside the side sheet (in the safe area), not under it; the map's whole height.
    expect(options.padding.left).toBe(
      ON_ITS_SIDE.insets.left + mapChrome.sheet.side.width + spacing.xl,
    );
    // The property clears the footer line.
    expect(options.padding.bottom).toBeGreaterThanOrEqual(FOOTER_ROW);
    // Moving the sheet never refits it.
    const calls = fakeCamera.fitBounds.mock.calls.length;
    await swipe('increment');
    expect(fakeCamera.fitBounds.mock.calls.length).toBe(calls);
  });

  it('at full stands beside the map: the chrome stays and the pill moves beside it', async () => {
    await showMap();
    await swipe('increment');
    await swipe('increment');
    const sheet = sheetRect();
    expect(sheet.y).toBe(layout.map.y);
    expect(sheet.height).toBe(layout.map.height);
    expect(flat(byId('map-chrome-stack')).opacity ?? 1).not.toBe(0);
    expect(pillRect().x).toBeGreaterThanOrEqual(sheet.x + sheet.width);
    expect(screen.getByRole('button', { name: CONTROL_LABELS.layers })).toBeTruthy();
  });
});
