// The map-first map chrome (docs/DESIGN.md, redesign spec 3 and 6.8): the freshness ring, padded
// marker tap areas, the readout strip with missing data, and the bottom sheet's states, in both
// themes.
import {
  darkTheme,
  fontWidth,
  UI_BORDER_WIDTH,
  UI_FONT_FACES,
  lightTheme,
  mapChrome,
  mapPictures,
  sheetDetentHeights,
  sheetPeek,
  textWidth,
  uiThemes,
  type Theme,
  type ThemePreference,
} from '@huntclub/design';
import {
  CALM,
  UNKNOWN_VALUE,
  conditionsReadout,
  describeFreshness,
  type ConditionsReadout,
} from '@huntclub/shared';
import { render, screen, within } from '@testing-library/react-native';
import { AlarmClock, Hand } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';

import { NOW, hunterFixture, openStandFixture, sheetFixture } from '../../test-utils/mapFixtures';
import { iconsOf } from '../../test-utils/icons';
import { inTheme } from '../../test-utils/themeAudit';
import type { IncomingAlert } from '../../safety/alerts';
import { HELP_MARKER_WORDS, HelpMarker } from '../../safety/components/HelpMarker';
import { ASK_FOR_A_HAND_SHORT } from '../../safety/wording';
import { maxFontScale, sizes, spacing } from '../../theme';
import { CHANGE_MODE } from '../../checkin/modes';
import { FRESHNESS_RING, HunterMarker } from '../components/HunterMarker';
import {
  MapBottomSheet,
  NOBODY_SEES_YOU,
  NOT_CHECKED_IN,
  OUT_NOW,
} from '../components/MapBottomSheet';
import { HALO_STEPS } from '../components/MapLabel';
import { MARKER_ANCHOR } from '../components/MarkerHitArea';
import { OpenStandMarker } from '../components/OpenStandMarker';
import { ReadoutStrip, splitUnit } from '../components/ReadoutStrip';

const flat = (style: unknown) =>
  (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;
const styleOf = (testID: string, index = 0) =>
  flat(screen.getAllByTestId(testID)[index]!.props.style);
const num = (value: unknown) => (typeof value === 'number' ? value : 0);

const NEAR = { lat: 40.8, lon: -77.85 };

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);

// Whether the window is short (a phone on its side); `isShortWindow` itself is tested in
// @huntclub/design.
let mockShortWindow = false;
jest.mock('../useShortWindow', () => ({ useShortWindow: () => mockShortWindow }));

const THEMES: [ThemePreference, Theme][] = [
  ['dark', darkTheme],
  ['light', lightTheme],
];

const { markers: MARKERS, sheet: SHEET } = mapChrome;

async function draw(ui: ReactElement, theme: ThemePreference, ready: string | RegExp) {
  const view = await render(await inTheme(ui, theme));
  await screen.findAllByText(ready);
  return view.container;
}

describe('the freshness ring', () => {
  it.each(THEMES)(
    'is solid green when fresh, broken gold when stale, faded grey after (%s)',
    async (name, theme) => {
      await draw(
        <>
          <HunterMarker hunter={hunterFixture(1)} now={NOW} />
          <HunterMarker hunter={hunterFixture(5)} now={NOW} />
          <HunterMarker hunter={hunterFixture(30)} now={NOW} />
        </>,
        name,
        'Dale',
      );
      const rings = [0, 1, 2].map((i) => styleOf('freshness-ring', i));
      expect(rings.map((r) => [r.borderColor, r.borderStyle, r.opacity])).toEqual([
        [theme.colors.fresh, 'solid', 1],
        [theme.colors.stale, 'dashed', 1],
        [theme.colors.textSecondary, 'solid', FRESHNESS_RING.faded.opacity],
      ]);
      expect(FRESHNESS_RING.faded.opacity).toBeLessThan(1);
      // The label keeps full contrast and says how old: an old position never reads as live.
      for (const minutes of [5, 30]) {
        const age = describeFreshness(NOW - minutes * 60_000, NOW).short;
        expect(screen.getByText(age)).toBeTruthy();
      }
      expect(screen.getByLabelText(/30 minutes ago, last known position$/)).toBeTruthy();
    },
  );

  it('never draws a radio with a wrong clock as live', async () => {
    await draw(<HunterMarker hunter={hunterFixture(-30)} now={NOW} />, 'dark', /time unknown/i);
    expect(styleOf('freshness-ring').borderStyle).toBe('dashed');
  });

  it('draws the ring only, no label, in the chat’s strip', async () => {
    await draw(<HunterMarker hunter={hunterFixture(1)} now={NOW} compact />, 'dark', 'DM');
    expect(screen.queryByTestId('hunter-label')).toBeNull();
    expect(screen.queryByText('Dale')).toBeNull();
  });
});

describe("a hunter's label (UI review 2026-12-03: crisp words on a solid halo)", () => {
  it.each(THEMES)("draws the age in the map picture's ink, not muted grey (%s)", async (name) => {
    const hunter = hunterFixture(2);
    const age = describeFreshness(hunter.heardAt, NOW).short;
    await draw(<HunterMarker hunter={hunter} now={NOW} />, name, age);
    // Off a styled map, the app theme's picture (on a map, its style's: mapFooter.test).
    const picture = mapPictures[name as 'dark' | 'light'];
    // The words themselves (the halo's copies are hidden from screen readers).
    expect(flat(screen.getByText(age).props.style).color).toBe(picture.text);
    const halo = within(screen.getByTestId('hunter-label')).getAllByText(age, {
      includeHiddenElements: true,
    });
    const copies = halo.filter((n) => flat(n.props.style).color === picture.halo);
    expect(copies).toHaveLength(HALO_STEPS.length);
  });

  it('fills the halo: two rings of copies, no gap over 1.25 px on a ring', () => {
    const halo = mapChrome.labels.text.halo;
    const byRing = new Map<number, { dx: number; dy: number }[]>();
    for (const step of HALO_STEPS) {
      const r = Math.round(Math.hypot(step.dx, step.dy) * 10) / 10;
      byRing.set(r, [...(byRing.get(r) ?? []), step]);
    }
    expect([...byRing.keys()].sort()).toEqual([halo / 2, halo]);
    for (const [r, steps] of byRing) {
      const gap = 2 * r * Math.sin(Math.PI / steps.length);
      expect(gap).toBeLessThanOrEqual(1.25);
    }
  });
});

describe('markers (redesign spec 3)', () => {
  it('draws a hunter as 13/600 initials in a 32 px card circle, padded to a 48 px tap zone', async () => {
    await draw(<HunterMarker hunter={hunterFixture(1)} now={NOW} />, 'dark', 'DM');
    const hit = styleOf('hunter-hit-area');
    expect([hit.minWidth, hit.minHeight]).toEqual([sizes.minTapTarget, sizes.minTapTarget]);
    const ring = styleOf('freshness-ring');
    expect([ring.minWidth, ring.minHeight, ring.borderWidth]).toEqual([
      MARKERS.hunter.size,
      MARKERS.hunter.size,
      MARKERS.hunter.ring,
    ]);
    expect(ring.backgroundColor).toBe(uiThemes.dark.colors.card);
    expect(MARKERS.hunter.size).toBe(32);
    const initials = flat(screen.getByText('DM').props.style);
    expect([initials.fontSize, initials.fontFamily]).toEqual([
      13,
      UI_FONT_FACES[uiThemes.dark.text.initials.weight],
    ]);
    expect(uiThemes.dark.text.initials.weight).toBe(600);
    // The label: the name over the age, boxless.
    expect(flat(screen.getByTestId('hunter-label').props.style).backgroundColor).toBeUndefined();
  });

  it('draws a stand as a 28 px card square with a 1 px border, padded to 48, "Available" on its label', async () => {
    await draw(<OpenStandMarker stand={openStandFixture} />, 'dark', 'Ridge Stand');
    const hit = styleOf('stand-hit-area');
    expect([hit.minWidth, hit.minHeight]).toEqual([sizes.minTapTarget, sizes.minTapTarget]);
    const square = styleOf('stand-square');
    expect([square.width, square.height, square.borderWidth, square.borderRadius]).toEqual([
      28,
      28,
      UI_BORDER_WIDTH,
      uiThemes.dark.radius.md,
    ]);
    expect([square.backgroundColor, square.borderColor]).toEqual([
      uiThemes.dark.colors.card,
      uiThemes.dark.colors.border,
    ]);
    expect(MARKERS.stand.size).toBe(28);
    expect(flat(screen.getByText('Available').props.style).color).toBe(darkTheme.colors.fresh);
    expect(screen.getByLabelText('Ridge Stand, ladder stand, available')).toBeTruthy();
  });
});

describe('markers (redesign spec 3)', () => {
  it('rings the selected stand 2 px in --primary, keeping its centre', async () => {
    await draw(
      <OpenStandMarker stand={openStandFixture} selected onPress={jest.fn()} />,
      'dark',
      'Ridge Stand',
    );
    const square = styleOf('stand-square');
    const grow = MARKERS.selectedRing - UI_BORDER_WIDTH;
    expect([square.borderWidth, square.borderColor]).toEqual([
      MARKERS.selectedRing,
      uiThemes.dark.colors.primary,
    ]);
    expect([square.width, square.margin]).toEqual([MARKERS.stand.size + 2 * grow, -grow]);
    expect(screen.getByRole('button', { selected: true })).toBeTruthy();
  });
});

/** Dale asked for a hand two minutes ago, near the map's centre. */
const asked: IncomingAlert = {
  kind: 'help',
  key: 'help:1:2',
  node: 1,
  name: 'Dale',
  heardAt: NOW - 2 * 60_000,
  pin: NEAR,
  seen: false,
};

describe('markers (redesign spec 3)', () => {
  describe('someone who asked for a hand (HelpMarker)', () => {
    it.each(THEMES)(
      "is a hunter's 32 px circle in a 48 px box, gold with a hand, never red (%s)",
      async (name, theme) => {
        const view = await draw(<HelpMarker alert={asked} now={NOW} />, name, 'Dale');
        const ui = uiThemes[name === 'dark' ? 'dark' : 'light'];
        const hit = styleOf('help-hit-area');
        expect([hit.minWidth, hit.minHeight]).toEqual([sizes.minTapTarget, sizes.minTapTarget]);
        const ring = styleOf('help-ring');
        expect([ring.minWidth, ring.minHeight, ring.borderWidth, ring.borderStyle]).toEqual([
          MARKERS.hunter.size,
          MARKERS.hunter.size,
          MARKERS.hunter.ring,
          'solid',
        ]);
        expect([ring.borderColor, ring.backgroundColor]).toEqual([
          ui.colors.warning,
          ui.colors['warning-tint'],
        ]);
        // Ask for a Hand's gold: no red (destructive or the alert red) anywhere on it.
        const reds = [ui.colors.destructive, ui.colors.alert, darkTheme.colors.alert];
        expect(reds).not.toContain(ring.borderColor);
        expect(reds).not.toContain(ring.backgroundColor);
        expect(iconsOf(view, Hand)).toEqual([
          { size: MARKERS.help.icon, color: ui.colors.warning },
        ]);
        expect(iconsOf(view, AlarmClock)).toEqual([]);
        // The name over what, in gold, and how long ago: never "SOS" or "Emergency".
        const what = screen.getAllByText(`${HELP_MARKER_WORDS.help}, 2 min ago`);
        expect(flat(what[what.length - 1]!.props.style).color).toBe(theme.colors.warning);
        expect(screen.queryByText(/SOS|emergency|911/i)).toBeNull();
        expect(screen.getByLabelText('Dale asked for a hand, 2 minutes ago')).toBeTruthy();
      },
    );

    it('shows an alarm clock for someone overdue, and nothing without a pin', async () => {
      const overdue: IncomingAlert = { ...asked, kind: 'overdue', key: 'overdue:1:3' };
      const view = await draw(<HelpMarker alert={overdue} now={NOW} />, 'dark', 'Dale');
      expect(iconsOf(view, AlarmClock)).toHaveLength(1);
      expect(iconsOf(view, Hand)).toEqual([]);
      expect(screen.getByLabelText('Dale is overdue, 2 minutes ago')).toBeTruthy();
      const { pin: _pin, ...unpinned } = asked;
      await render(await inTheme(<HelpMarker alert={unpinned} now={NOW} />, 'dark'));
      expect(screen.queryByTestId('help-ring')).toBeNull();
    });
  });
});

describe('markers (redesign spec 3)', () => {
  it('puts the centre of the 48 px box, not the label, on the point', () => {
    expect(MARKER_ANCHOR).toEqual({ anchor: 'left', offset: [-sizes.minTapTarget / 2, 0] });
  });
});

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
    const row = styleOf('map-sheet-peek-actions');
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
      const row = styleOf('map-sheet-peek-actions');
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
