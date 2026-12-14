// The map-first map chrome (docs/DESIGN.md, redesign spec 3 and 6.8): the freshness ring, padded
// marker tap areas, the readout strip with missing data, and the bottom sheet's states, in both
// themes.
import {
  darkTheme,
  UI_BORDER_WIDTH,
  UI_FONT_FACES,
  mapChrome,
  mapPictures,
  uiThemes,
} from '@huntclub/design';
import { describeFreshness } from '@huntclub/shared';
import { render, screen, within } from '@testing-library/react-native';
import { AlarmClock, Hand } from 'lucide-react-native';

import { NOW, hunterFixture, openStandFixture } from '../../test-utils/mapFixtures';
import { iconsOf } from '../../test-utils/icons';
import { draw, NEAR, styleById, THEMES } from '../../test-utils/mapChrome';
import { flat } from '../../test-utils/styles';
import { inTheme } from '../../test-utils/themeAudit';
import type { IncomingAlert } from '../../safety/alerts';
import { HELP_MARKER_WORDS, HelpMarker } from '../../safety/components/HelpMarker';
import { sizes } from '../../theme';
import { FRESHNESS_RING, HunterMarker } from '../components/HunterMarker';
import { HALO_STEPS } from '../components/MapLabel';
import { MARKER_ANCHOR } from '../components/MarkerHitArea';
import { OpenStandMarker } from '../components/OpenStandMarker';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);

// The window is tall (a phone upright); `isShortWindow` itself is tested in @huntclub/design.
jest.mock('../useShortWindow', () => ({ useShortWindow: () => false }));

const { markers: MARKERS } = mapChrome;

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
      const rings = [0, 1, 2].map((i) => styleById('freshness-ring', i));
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
    expect(styleById('freshness-ring').borderStyle).toBe('dashed');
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
    const hit = styleById('hunter-hit-area');
    expect([hit.minWidth, hit.minHeight]).toEqual([sizes.minTapTarget, sizes.minTapTarget]);
    const ring = styleById('freshness-ring');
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
    const hit = styleById('stand-hit-area');
    expect([hit.minWidth, hit.minHeight]).toEqual([sizes.minTapTarget, sizes.minTapTarget]);
    const square = styleById('stand-square');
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
    const square = styleById('stand-square');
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
        const hit = styleById('help-hit-area');
        expect([hit.minWidth, hit.minHeight]).toEqual([sizes.minTapTarget, sizes.minTapTarget]);
        const ring = styleById('help-ring');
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
