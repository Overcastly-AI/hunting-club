// The Map tab's sheet: its detents, its peek and full states, Out now and Change mode.
import { mapChrome, SHEET_TOGGLE, sheetPeek, FOOTER_ROW } from '@huntclub/design';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { CHANGE_MODE } from '../../checkin/modes';
import { CHECK_IN_ROUTE } from '../../checkin/routes';
import { hitHeight, slopOf } from '../../test-utils/a11yAudit';
import { HUNTER_NAMES, heardOccupancy } from '../../test-utils/checkInFixtures';
import { fakeCamera } from '../../test-utils/fakeMapLibre';
import { layout, num, byId, footerRect } from '../../test-utils/mapChromeRects';
import { hunterFixture } from '../../test-utils/mapFixtures';
import { clubRadio, showMap, swipe, askForHand, mapScreenHooks } from '../../test-utils/showMap';
import { nodeStyle as flat } from '../../test-utils/styles';
import { sizes } from '../../theme';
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

describe('the sheet', () => {
  it('peeks with the status, Check In and Ask for a Hand, and moves between detents', async () => {
    await showMap();
    expect(screen.getByTestId('map-sheet-handle').props.accessibilityValue).toEqual({
      text: 'Peek',
    });
    expect(screen.getByRole('button', { name: 'Check In' })).toBeTruthy();
    expect(askForHand()).toBeTruthy();
    await swipe('increment');
    expect(screen.getByTestId('map-sheet-handle').props.accessibilityValue).toEqual({
      text: 'Half open',
    });
    expect(screen.getByRole('button', { name: /^Nearest stand: Ridge Stand/ })).toBeTruthy();
    await swipe('increment');
    expect(screen.getByTestId('map-sheet-handle').props.accessibilityValue).toEqual({
      text: 'Open',
    });
    await swipe('increment');
    expect(screen.getByTestId('map-sheet-handle').props.accessibilityValue).toEqual({
      text: 'Open',
    });
  });

  it('never offers a stand someone is in as the nearest stand', async () => {
    const radio = clubRadio();
    const heard = heardOccupancy();
    radio.club = { ...radio.club!, ...heard };
    await showMap({ radio });
    await swipe('increment');
    expect(screen.getByRole('button', { name: /^Nearest stand: Ridge Stand/ })).toBeTruthy();
    const [sam] = [...HUNTER_NAMES.keys()] as [number];
    await act(() => heard.hear([{ node: sam, standId: 1 }]));
    expect(screen.queryByRole('button', { name: /^Nearest stand/ })).toBeNull();
    await act(() => heard.hear([]));
    expect(screen.getByRole('button', { name: /^Nearest stand: Ridge Stand/ })).toBeTruthy();
  });

  it('checked in: the status, Ask for a Hand and Check Out', async () => {
    await showMap({ checkedIn: true });
    expect(screen.getByText('At Ridge Stand')).toBeTruthy();
    expect(screen.getByText(/^Since .* · 40 min ago$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Check Out' })).toBeTruthy();
    expect(askForHand()).toBeTruthy();
  });
});

describe('the sheet', () => {
  // UAT 2026-12-11 (runs 209-215): checked in at a stand, the status took two lines, the peek
  // grew past the spec's and its top cut through the scale bar and the credit. The footer line
  // and the open map are laid out from the heights the sheet draws (sheetDetentHeights with the
  // measured peek), in every theme.
  it.each(['dark', 'red', 'light'] as const)(
    'keeps the footer line above a checked-in peek that grew, in the %s theme',
    async (theme) => {
      await showMap({ checkedIn: true, theme });
      const grown = sheetPeek('app') + 2 * mapChrome.footer.height;
      // The peek is a pan responder that declines touches, so the test renderer will not fire
      // its layout: its handler is called as the native layout would.
      const peek = screen.getByTestId('map-sheet-peek');
      await act(() =>
        peek.props.onLayout({
          nativeEvent: { layout: { x: 0, y: 0, width: layout.scene.width, height: grown } },
        }),
      );
      // The sheet's top edge at the measured peek (DetentSheet draws it from the same heights),
      // up from the tab bar's top (sheetRect's bottom).
      const sheetTop = layout.scene.height - grown;
      const footer = footerRect();
      // Wholly above the sheet's top edge, as when not checked in.
      expect(footer.y + footer.height).toBeLessThanOrEqual(sheetTop);
      // The same rule Fit property keeps (openMapInsets: the peek, then the footer line's row).
      await fireEvent.press(
        await screen.findByRole('button', { name: CONTROL_LABELS.fitProperty }),
      );
      const { fakeCamera } = jest.requireActual('../../test-utils/fakeMapLibre');
      const [, options] = fakeCamera.fitBounds.mock.calls.at(-1);
      expect(options.padding.bottom).toBe(grown + FOOTER_ROW);
    },
  );
});

describe('the sheet at full', () => {
  const chromeIds = ['map-chrome-pill', 'map-chrome-stack', 'map-chrome-footer'];

  it('hides the pill, stack and footer, and its header names the club with a collapse to half', async () => {
    await showMap();
    await swipe('increment');
    await swipe('increment');
    expect(screen.getByTestId('map-sheet-handle').props.accessibilityValue).toEqual({
      text: 'Open',
    });
    for (const id of chromeIds) {
      const piece = byId(id);
      expect(flat(piece).opacity).toBe(0);
      expect(piece.props.pointerEvents).toBe('none');
      expect(piece.props.accessibilityElementsHidden).toBe(true);
    }
    // Hidden from screen readers: the only club name read out is the sheet's header.
    expect(screen.queryByRole('button', { name: /^Pine Ridge Hunt Club\./ })).toBeNull();
    expect(within(byId('map-chrome-sheet')).getByText('Pine Ridge Hunt Club')).toBeTruthy();
    // Ask for a Hand stays one tap away at every detent.
    expect(askForHand()).toBeTruthy();
    // A ghost icon button, its hit area padded to 48 (hitSlop).
    const collapse = screen.getByRole('button', { name: SHEET_TOGGLE.less });
    expect(num(flat(collapse).width) + slopOf(collapse).across).toBeGreaterThanOrEqual(
      sizes.minTapTarget,
    );
    expect(hitHeight(collapse)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    await fireEvent.press(collapse);
    expect(screen.getByTestId('map-sheet-handle').props.accessibilityValue).toEqual({
      text: 'Half open',
    });
    for (const id of chromeIds) expect(flat(byId(id)).opacity).toBe(1);
    expect(screen.queryByRole('button', { name: SHEET_TOGGLE.less })).toBeNull();
    expect(screen.getByRole('button', { name: /^Pine Ridge Hunt Club\./ })).toBeTruthy();
  });
});

describe("the sheet's Out now and Change mode", () => {
  it('a tap on an Out now hunter flies the map to them', async () => {
    await showMap();
    await swipe('increment');
    fakeCamera.flyTo.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: /^Dale, Creek Stand/ }));
    const dale = hunterFixture(0).position;
    expect(fakeCamera.flyTo).toHaveBeenCalledWith(
      expect.objectContaining({ center: [dale.lon, dale.lat] }),
    );
  });

  it('says Change mode, as Check In does, and opens Check In', async () => {
    await showMap({ checkedIn: true });
    await swipe('increment');
    expect(screen.queryByText('Change spot')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: CHANGE_MODE }));
    expect(router.navigate).toHaveBeenCalledWith(CHECK_IN_ROUTE);
  });
});
