// The map-first map chrome (docs/DESIGN.md, redesign spec 3 and 6.8): the readout strip with
// missing data, and the bottom sheet's states, in both themes.
import {
  fontWidth,
  UI_BORDER_WIDTH,
  mapChrome,
  sheetDetentHeights,
  sheetPeek,
  textWidth,
  uiThemes,
} from '@huntclub/design';
import { CALM, UNKNOWN_VALUE, conditionsReadout, type ConditionsReadout } from '@huntclub/shared';
import { screen, within } from '@testing-library/react-native';
import { Hand } from 'lucide-react-native';

import { NOW, hunterFixture, sheetFixture } from '../../test-utils/mapFixtures';
import { iconsOf } from '../../test-utils/icons';
import { draw, NEAR, styleById, THEMES } from '../../test-utils/mapChrome';
import { flat } from '../../test-utils/styles';
import { ASK_FOR_A_HAND_SHORT } from '../../safety/wording';
import { maxFontScale, spacing } from '../../theme';
import { CHANGE_MODE } from '../../checkin/modes';
import {
  MapBottomSheet,
  NOBODY_SEES_YOU,
  NOT_CHECKED_IN,
  OUT_NOW,
} from '../components/MapBottomSheet';
import { splitUnit } from '../../components/ReadoutCells';
import { ReadoutStrip } from '../components/ReadoutStrip';

const num = (value: unknown) => (typeof value === 'number' ? value : 0);

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);

// Whether the window is short (a phone on its side); `isShortWindow` itself is tested in
// @huntclub/design.
let mockShortWindow = false;
jest.mock('../useShortWindow', () => ({ useShortWindow: () => mockShortWindow }));

const { sheet: SHEET } = mapChrome;

const full = conditionsReadout({
  place: { lat: 46, lon: -94 },
  now: NOW,
  windMph: 6,
  windFromDeg: 315,
  temperatureF: 34,
});

describe('the readout strip', () => {
  it('splits each readout into its number and a small unit', () => {
    expect(splitUnit('6:52 AM')).toEqual({ value: '6:52', unit: 'am' });
    expect(splitUnit('NW 6 mph')).toEqual({ value: 'NW 6', unit: 'mph' });
    expect(splitUnit('34°F')).toEqual({ value: '34', unit: '°f' });
    expect(splitUnit(CALM)).toEqual({ value: CALM, unit: null });
    expect(splitUnit(UNKNOWN_VALUE)).toEqual({ value: UNKNOWN_VALUE, unit: null });
  });

  it('reads sunrise, sunset, wind from and temperature, in that order', async () => {
    await draw(<ReadoutStrip readout={full} />, 'dark', 'Sunrise');
    expect(
      screen.getAllByText(/^(Sunrise|Sunset|Wind from|Temp)$/).map((n) => n.props.children),
    ).toEqual(['Sunrise', 'Sunset', 'Wind from', 'Temp']);
    // The number in a readout, its unit drawn small inside it.
    expect(screen.getByText('NW 6 mph')).toBeTruthy();
    expect(
      screen.getByLabelText(/Wind 6 mph from NW, blowing toward SE\. Temperature 34°F\.$/),
    ).toBeTruthy();
  });

  it.each([
    ['no place and no forecast', conditionsReadout({ place: null, now: NOW })],
    [
      'a place but no forecast',
      conditionsReadout({ place: { lat: 46, lon: -94 }, now: NOW, windMph: null }),
    ],
  ] as [string, ConditionsReadout][])(
    'shows "—" for what is not known: %s',
    async (_name, readout) => {
      await draw(<ReadoutStrip readout={readout} />, 'dark', 'Wind from');
      const unknown = screen.queryAllByText(UNKNOWN_VALUE);
      expect(unknown.length).toBe(
        [readout.sunrise, readout.sunset, readout.wind, readout.temperature].filter(
          (cell) => cell.short === UNKNOWN_VALUE,
        ).length,
      );
      expect(unknown.length).toBeGreaterThanOrEqual(2);
      expect(screen.getByLabelText(/Wind not known\. Temperature not known\.$/)).toBeTruthy();
    },
  );

  it('never mentions legal shooting hours, first light or last light', async () => {
    const container = await draw(<ReadoutStrip readout={full} />, 'dark', 'Sunrise');
    const words = container
      .queryAll(() => true)
      .flatMap((node) => (typeof node.props.children === 'string' ? [node.props.children] : []));
    expect(words.join(' ')).not.toMatch(/shooting|legal|light/i);
  });
});

describe('the bottom sheet', () => {
  it('not checked in: the status, Check In (48 tall) and Ask for a Hand (a 48 outline square), no sunset', async () => {
    await draw(
      <MapBottomSheet
        {...sheetFixture({ audience: 'club' })}
        state="notCheckedIn"
        onCheckIn={jest.fn()}
      />,
      'dark',
      NOT_CHECKED_IN,
    );
    expect(screen.getByText(NOBODY_SEES_YOU)).toBeTruthy();
    // The sunset time is in the top pill only.
    expect(screen.queryByText(/until sunset|Sunset/)).toBeNull();
    const checkIn = flat(screen.getByRole('button', { name: 'Check In' }).props.style);
    expect([checkIn.minHeight, checkIn.backgroundColor]).toEqual([
      SHEET.actionRow,
      uiThemes.dark.colors.primary,
    ]);
    const ask = screen.getByRole('button', { name: 'Ask for a Hand' });
    expect(ask.props.accessibilityHint).toBe('Pings club members');
    const box = flat(ask.props.style);
    expect([box.minWidth, box.minHeight]).toEqual([SHEET.actionRow, SHEET.actionRow]);
    // Every icon has a word: the hand over its word, in the same calm gold (never red).
    const word = within(ask).getByText(ASK_FOR_A_HAND_SHORT);
    expect(flat(word.props.style).color).toBe(uiThemes.dark.colors.warning);
  });

  it.each(THEMES)(
    'draws Ask for a Hand as an outline with a gold hand, never red (%s)',
    async (name, theme) => {
      const ui = uiThemes[name === 'light' ? 'light' : 'dark'];
      await draw(
        <MapBottomSheet {...sheetFixture()} state="notCheckedIn" onCheckIn={jest.fn()} />,
        name,
        NOT_CHECKED_IN,
      );
      const ask = flat(screen.getByRole('button', { name: 'Ask for a Hand' }).props.style);
      expect([ask.backgroundColor, ask.borderColor]).toEqual([ui.colors.card, ui.colors.border]);
      expect(iconsOf(screen.root!, Hand)).toEqual([
        { size: SHEET.askForHand.icon, color: ui.colors.warning },
      ]);
      for (const red of [theme.colors.alert, theme.colors.danger, ui.colors.destructive]) {
        expect([ask.backgroundColor, ask.borderColor]).not.toContain(red);
      }
      expect(screen.queryByText(/SOS|911|emergency/i)).toBeNull();
    },
  );
});

describe('the bottom sheet', () => {
  it('checked in on the move: where and since when, Check Out and Ask for a Hand; half has the rest', async () => {
    await draw(
      <MapBottomSheet
        {...sheetFixture({
          detent: 'half',
          nearestStand: {
            stand: { meshId: 2, name: 'Ridge Ladder', position: NEAR },
            distance: '0.3 mi',
          },
          hunters: [hunterFixture(2)],
        })}
        state="checkedIn"
        place={{ kind: 'moving' }}
        checkedInAt={NOW - 5 * 60_000}
        onCheckOut={jest.fn()}
        onChangeMode={jest.fn()}
      />,
      'dark',
      'On the move',
    );
    expect(screen.getByText(/^Since .* · 5 min ago$/)).toBeTruthy();
    expect(screen.queryByText(NOBODY_SEES_YOU)).toBeNull();
    for (const name of [
      'Check Out',
      'Ask for a Hand',
      CHANGE_MODE,
      'Log a harvest. Private',
      'Nearest stand: Ridge Ladder, 0.3 mi away',
    ]) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    // Out now, with its count, then each hunter's row: ring, name, where and how long ago.
    expect(screen.getByText(OUT_NOW)).toBeTruthy();
    expect(screen.getByText('1')).toBeTruthy();
    expect(screen.getByLabelText(/^Dale, Creek Stand, 2 minutes ago$/)).toBeTruthy();
    // Only the primary action is orange.
    const orange = screen.container.queryAll(
      (n) =>
        typeof n.type === 'string' &&
        flat(n.props.style).backgroundColor === uiThemes.dark.colors.primary,
    );
    expect(orange).toHaveLength(1);
  });
});

describe('the bottom sheet', () => {
  it("peeks at the app's 88 px: the grabber, then one 48 px row of the status and the actions", async () => {
    await draw(
      <MapBottomSheet {...sheetFixture()} state="notCheckedIn" onCheckIn={jest.fn()} />,
      'dark',
      NOT_CHECKED_IN,
    );
    const sheet = flat(screen.getByTestId('map-chrome-sheet').props.style);
    const { full } = sheetDetentHeights(701, 'app');
    expect(sheet.top).toBe(47 + 701 - full);
    expect(sheet.transform).toEqual([{ translateY: full - sheetPeek('app') }]);
    expect(sheetPeek('app')).toBe(88);
    expect([sheet.borderTopLeftRadius, sheet.backgroundColor]).toEqual([
      uiThemes.dark.radius.xl,
      uiThemes.dark.colors.card,
    ]);
    const row = styleById('map-sheet-peek-actions');
    expect([row.flexDirection, row.minHeight]).toEqual(['row', SHEET.actionRow]);
    expect(flat(screen.getByTestId('map-sheet-handle').props.style).minHeight).toBe(
      SHEET.actionRow,
    );
  });
});

describe('the bottom sheet', () => {
  it('on a short window (851 by 393) keeps the status and both actions in the 360 px side sheet', async () => {
    mockShortWindow = true;
    try {
      await draw(
        <MapBottomSheet {...sheetFixture()} state="notCheckedIn" onCheckIn={jest.fn()} />,
        'dark',
        NOT_CHECKED_IN,
      );
      const sheet = flat(screen.getByTestId('map-chrome-sheet').props.style);
      const { full } = sheetDetentHeights(701, 'app', true);
      expect(sheetPeek('app', true)).toBe(sheetPeek('app'));
      expect(sheet.transform).toEqual([{ translateY: full - sheetPeek('app', true) }]);
      expect(screen.getByText(NOBODY_SEES_YOU)).toBeTruthy();
      // The side sheet: docked bottom left in the safe area, the map open beside it.
      expect([sheet.left, sheet.width, sheet.right]).toEqual([
        0,
        Math.min(SHEET.side.width, 390),
        undefined,
      ]);
      // Every target is still 48 px or more: the status, Check In and Ask for a Hand.
      expect(flat(screen.getByTestId('map-sheet-handle').props.style).minHeight).toBe(
        SHEET.actionRow,
      );
      const ask = flat(screen.getByRole('button', { name: 'Ask for a Hand' }).props.style);
      expect([ask.minWidth, ask.minHeight]).toEqual([SHEET.actionRow, SHEET.actionRow]);
      // Check In's word is never cut (200% text grows it) and never broken letter by letter: the
      // row wraps (the actions under the status) and gives it one line at the largest text size.
      const word = within(screen.getByRole('button', { name: 'Check In' })).getByText('Check In');
      expect(word.props.numberOfLines).toBeUndefined();
      const row = styleById('map-sheet-peek-actions');
      expect(row.flexWrap).toBe('wrap');
      const room =
        SHEET.side.width - 2 * num(row.paddingHorizontal) - num(row.gap) - SHEET.actionRow;
      const { text, control } = uiThemes.dark;
      const needs =
        2 * (SHEET.checkIn.padding + UI_BORDER_WIDTH) +
        control.icon +
        spacing[2] +
        textWidth('Check In', text.title.size * maxFontScale, fontWidth.title);
      expect(room).toBeGreaterThanOrEqual(needs);
    } finally {
      mockShortWindow = false;
    }
  });
});
