// UI Director's ruling (2026-12-11): on the night styles every surface floating over the map
// follows the style, not the page's theme (a white slab on a red-light map ruins night vision):
// Red light's reds and Night Scout's dark in both page themes, the page's on the rest.
import {
  COMPACT_MEDIA,
  MIN_TEXT_CONTRAST,
  MIN_UI_CONTRAST,
  THEME_ATTRIBUTE,
  contrastRatio,
  surfaceTheme,
  themes,
  uiStylesCss,
} from '@huntclub/design';
import { colorsIn, floatingContrast, isNearWhite, offRedLight } from '@huntclub/design/testing';
import {
  DEFAULT_LAYER_CHOICES,
  MAP_STYLES,
  PLACE_SEARCH_WORDS,
  SEARCH_CONTROL,
  chooseMapStyle,
  mapStyleIdOf,
  switchOverlay,
} from '@huntclub/shared';
import { matchMediaOnly } from '@huntclub/ui/testing/media';
import { fireEvent, screen, within } from '@testing-library/react';
import { slot } from '../map/slots';
import { ADMIN_NAV_LABEL, TAB_BAR_LABEL } from '../shell/shellNav';
import { renderSignedIn } from '../testing/app';
import { atTime } from '../testing/clock';
import {
  MIDDAY,
  desktop,
  inPageTheme,
  plan,
  sheet,
  storeLayers,
  themeBlock,
  themeOf,
} from '../testing/mapChrome';
import { stubPointerEvents } from '../testing/mapPointer';

stubPointerEvents();

const PAGE_THEMES = ['light', 'dark'] as const;
type PageTheme = (typeof PAGE_THEMES)[number];
type StyleId = (typeof MAP_STYLES)[number]['id'];

describe.each(PAGE_THEMES)('the surfaces over the map, in the %s page theme', (pageTheme) => {
  it.each(MAP_STYLES.map((entry) => [entry.label, entry] as const))(
    'draws the stack, the pill and its card, the sheet, Layers, Map data and a legend on %s in its surfaces’ theme',
    async (_label, entry) => {
      const choices = switchOverlay(
        chooseMapStyle(DEFAULT_LAYER_CHOICES, entry.id),
        'publicLand',
        true,
      );
      storeLayers(choices);
      inPageTheme(pageTheme);
      atTime(MIDDAY);
      await renderSignedIn();
      const style = mapStyleIdOf(choices, pageTheme);
      const expected = surfaceTheme(style, pageTheme);
      if (entry.id === 'redLight') expect(expected).toBe('red');
      if (entry.id === 'nightScout') expect(expected).toBe('dark');
      if (entry.theme === null) expect(expected).toBe(pageTheme);
      const box = plan();
      expect(themeOf(box)).toBe(expected);
      for (const part of ['controls', 'pill', 'legend'] as const)
        expect(themeOf(box.querySelector(slot(part)))).toBe(expected);
      // The sheet sits beside the map in the view, not inside its box.
      expect(themeOf(sheet())).toBe(expected);
      // The conditions card and Layers portal out to the page: they carry it with them.
      fireEvent.click(box.querySelector(slot('pill'))!);
      expect(themeOf(document.querySelector(slot('conditions')))).toBe(expected);
      fireEvent.keyDown(box.querySelector(slot('pill'))!, { key: 'Escape' });
      fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
      const layers = document.querySelector(slot('layers'))!;
      expect(themeOf(layers)).toBe(expected);
      expect(themeOf(layers.querySelector(slot('mapData')))).toBe(expected);
      // Every word and icon on them at WCAG AA over the style's grounds.
      const { text, icon } = floatingContrast(themes[expected], style);
      expect(text).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(icon).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
      // The page's stylesheet declares that theme, red light's too.
      expect(themeBlock(expected)).toContain('--card:');
    },
  );
});

it("resolves Red light's surfaces to no near-white or blue colour", () => {
  expect(offRedLight([themeBlock('red')])).toEqual([]);
  // The check catches the daylight theme's white plate and blue.
  expect(offRedLight([themeBlock('light')])).toEqual(
    expect.arrayContaining(['#FFFFFF', '#1B5EA6']),
  );
});

// UI Director's review of PR 370 (2026-12-11): the desktop's Today panel beside the map, the
// frame round it (the inset's corners) and the phone's tab bar under it follow the night styles
// too; the icon stack's tooltip is the style's dark surface; Red light's search clear icon red.

/** My club's map on the style `id`, in the page's theme, at a size; resolves to its surfaces' theme. */
async function onStyle(id: StyleId, pageTheme: PageTheme, size: () => void) {
  const choices = chooseMapStyle(DEFAULT_LAYER_CHOICES, id);
  storeLayers(choices);
  inPageTheme(pageTheme);
  size();
  atTime(MIDDAY);
  await renderSignedIn();
  return surfaceTheme(mapStyleIdOf(choices, pageTheme), pageTheme);
}

/** The shell round the map: the inset (#main), the topbar and the sidebar. */
const shellParts = () => [
  document.getElementById('main'),
  document.querySelector('[data-slot="shell-topbar"]')!,
  screen.getByRole('navigation', { name: ADMIN_NAV_LABEL }),
];

afterEach(() => vi.unstubAllGlobals());

const NIGHT_STYLES = [
  ['Night Scout', 'nightScout'],
  ['Red light', 'redLight'],
] as const;

describe.each(PAGE_THEMES)('the shell round the map, in the %s page theme', (pageTheme) => {
  it.each(MAP_STYLES.map((entry) => [entry.label, entry.id] as const))(
    'draws the desktop’s Today panel and the whole shell round the map on %s in its surfaces’ theme',
    async (_label, id) => {
      const expected = await onStyle(id, pageTheme, desktop);
      const panel = document.querySelector(slot('clubPanel'))!;
      expect(within(panel as HTMLElement).getByText('Today')).toBeTruthy();
      expect(themeOf(panel)).toBe(expected);
      // The shell round the map too (UI Director's review of PR 371): the inset (its edge and
      // corners), the topbar and the sidebar, from one data-theme on the shell, none of their own.
      const [, topbar] = shellParts();
      for (const part of shellParts()) {
        expect(themeOf(part)).toBe(expected);
        expect(part!.hasAttribute(THEME_ATTRIBUTE)).toBe(false);
      }
      // The topbar on the inset's fill, its divider the Today panel's token.
      expect(topbar!.className).not.toMatch(/\bbg-/);
      expect(topbar!.className).toContain('border-border');
      expect(panel.className).toContain('border-border');
      // Its words and icons at WCAG AA on its fill (the canvas) and every surface in it.
      const style = mapStyleIdOf(chooseMapStyle(DEFAULT_LAYER_CHOICES, id), pageTheme);
      const { text, icon } = floatingContrast(themes[expected], style);
      expect(text).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(icon).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
      if (expected === 'red') expect(offRedLight([themeBlock('red')])).toEqual([]);
    },
  );

  it.each(NIGHT_STYLES)(
    'keeps the shell on Stands and zones in the page’s theme on %s',
    async (_label, id) => {
      await onStyle(id, pageTheme, desktop);
      window.location.hash = '#/stands';
      await screen.findByRole('heading', { level: 1, name: /Stands and zones/ });
      for (const part of shellParts()) expect(themeOf(part)).toBe(pageTheme);
    },
  );
});

describe.each(PAGE_THEMES)('the tab bar under the map, in the %s page theme', (pageTheme) => {
  it.each(MAP_STYLES.map((entry) => [entry.label, entry.id] as const))(
    'draws the phone’s tab bar under My club’s map on %s in its surfaces’ theme, the page’s elsewhere',
    async (_label, id) => {
      const expected = await onStyle(id, pageTheme, () => matchMediaOnly(COMPACT_MEDIA));
      const bar = screen.getByRole('navigation', { name: TAB_BAR_LABEL });
      expect(themeOf(bar)).toBe(expected);
      // Off the map page it is the page's again.
      fireEvent.click(within(bar).getByRole('link', { name: /Members/ }));
      await screen.findByRole('heading', { level: 1, name: /Members/ });
      expect(themeOf(bar)).toBe(pageTheme);
    },
  );
});

describe.each(PAGE_THEMES)('controls over the map, in the %s page theme', (pageTheme) => {
  it.each(NIGHT_STYLES)(
    'opens the icon stack’s tooltip on %s on its dark surface, never a light slab',
    async (_label, id) => {
      const expected = await onStyle(id, pageTheme, desktop);
      fireEvent.pointerMove(screen.getByRole('button', { name: 'Layers' }), {
        pointerType: 'mouse',
        movementX: 4,
        movementY: 4,
      });
      const tip = await screen.findByRole('tooltip', {}, { timeout: 2000 });
      const content = tip.closest('[data-slot="tooltip-content"]') ?? tip.parentElement!;
      expect(themeOf(content)).toBe(expected);
      expect(content.className).toContain('bg-tooltip');
      const { tooltip, onTooltip } = themes[expected].colors;
      expect(isNearWhite(tooltip)).toBe(false);
      expect(contrastRatio(onTooltip, tooltip)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      // The page's stylesheet declares that fill under the theme.
      expect(themeBlock(expected)).toContain(`--tooltip: ${tooltip};`);
    },
  );

  it('draws Red light’s search clear icon, once a place is typed, in its reds', async () => {
    const expected = await onStyle('redLight', pageTheme, desktop);
    fireEvent.click(screen.getByRole('button', { name: SEARCH_CONTROL }));
    const field = screen.getByRole('searchbox', { name: PLACE_SEARCH_WORDS.field });
    fireEvent.change(field, { target: { value: 'Cass County' } });
    expect(themeOf(field)).toBe(expected);
    // The clear icon is the browser's pseudo-element: the kit's stylesheet fills it with a
    // theme variable, which Red light declares in its reds.
    const rule = /input\[type='search'\]::-webkit-search-cancel-button \{([^}]*)\}/.exec(
      uiStylesCss(),
    )![1]!;
    expect(rule).toContain('appearance: none;');
    const variable = /background-color: var\((--[\w-]+)\)/.exec(rule)![1]!;
    const value = new RegExp(`${variable}: ([^;]+);`).exec(themeBlock(expected))![1]!;
    expect(offRedLight(colorsIn(value))).toEqual([]);
    expect(colorsIn(value).some(isNearWhite)).toBe(false);
  });
});
