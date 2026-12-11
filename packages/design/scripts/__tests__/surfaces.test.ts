// The surfaces floating over the map follow the night styles (UI Director's ruling, 2026-12-11):
// Red light's reds and Night Scout's dark theme whatever the page's or app's theme, every word
// and icon on them at WCAG AA, and nothing near-white or blue on Red light's.
import { BASEMAP_STYLE_IDS } from '../../src/basemaps';
import { styleSurfaceThemes, surfacePictureTheme, surfaceTheme } from '../../src/colors';
import { contrastRatio, MIN_TEXT_CONTRAST, MIN_UI_CONTRAST } from '../../src/contrast';
import { RED } from '../../src/redLight';
import { themes } from '../../src/theme';
import {
  colorsIn,
  floatingContrast,
  isBlue,
  isNearWhite,
  isRedOrAmber,
  offRedLight,
} from '../../src/testing';
import { uiThemes } from '../../src/ui';

const PAGE_THEMES = ['light', 'dark'] as const;
const NIGHT_STYLES = ['nightScout', 'redLight'] as const;

describe("the surfaces' theme on each map style", () => {
  it('is the night style’s own, whatever the page’s theme', () => {
    for (const page of PAGE_THEMES) {
      expect(surfaceTheme('redLight', page)).toBe('red');
      expect(surfaceTheme('nightScout', page)).toBe('dark');
    }
  });

  it('keeps the page’s theme on Hybrid (and Aerial, drawn as Hybrid) and Topo', () => {
    for (const page of PAGE_THEMES) {
      expect(surfaceTheme('hybrid', page)).toBe(page);
      expect(surfaceTheme('topo', page)).toBe(page);
    }
  });

  it('names every style', () => {
    expect(Object.keys(styleSurfaceThemes).sort()).toEqual([...BASEMAP_STYLE_IDS].sort());
  });

  it('shows Layers’ thumbnails in red light only on its own surfaces', () => {
    for (const page of PAGE_THEMES) {
      expect(surfacePictureTheme('redLight', page)).toBe('red');
      expect(surfacePictureTheme('nightScout', page)).toBe(page);
      expect(surfacePictureTheme('hybrid', page)).toBe(page);
    }
  });
});

describe('contrast on the floating surfaces (WCAG AA)', () => {
  for (const style of NIGHT_STYLES)
    for (const page of PAGE_THEMES)
      it(`on ${style} under the ${page} page: words 4.5:1, icons 3:1`, () => {
        const { text, icon } = floatingContrast(themes[surfaceTheme(style, page)], style);
        expect(text).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
        expect(icon).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
      });
});

// UI Director's review of PR 370 (2026-12-11): Night Scout's icon-stack tooltip was #ECEEEC, the
// dark theme's ink inverted. Over a night style a tooltip is the style's dark surface, light words.
describe('a tooltip over the night styles', () => {
  for (const style of NIGHT_STYLES)
    for (const page of PAGE_THEMES)
      it(`on ${style} under the ${page} page: a dark fill, its words at 4.5:1`, () => {
        const theme = surfaceTheme(style, page);
        const { tooltip, onTooltip, plate } = themes[theme].colors;
        expect(isNearWhite(tooltip)).toBe(false);
        // As dark as the surfaces it opens beside (no lighter than a step up from the plate).
        expect(contrastRatio(tooltip, plate)).toBeLessThan(1.5);
        expect(contrastRatio(onTooltip, tooltip)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
        expect(uiThemes[theme].colors.tooltip).toBe(tooltip);
        expect(uiThemes[theme].colors['tooltip-foreground']).toBe(onTooltip);
      });

  it('stays inverted on the daylight page (its ink, the canvas’s words)', () => {
    expect(themes.light.colors.tooltip).toBe(themes.light.colors.text);
    expect(themes.light.colors.onTooltip).toBe(themes.light.colors.canvas);
  });
});

describe("Red light's surfaces", () => {
  it('resolve to no near-white or blue colour, under either page theme', () => {
    for (const page of PAGE_THEMES) {
      const theme = themes[surfaceTheme('redLight', page)];
      const values = [...Object.values(theme.colors), ...Object.values(theme.effects)];
      expect(offRedLight(values)).toEqual([]);
      // The app's theme object (theme.css is held equal to it by the parity test).
      expect(offRedLight(Object.values(uiThemes[surfaceTheme('redLight', page)].colors))).toEqual(
        [],
      );
    }
  });

  it('draw their dividers in a dark red', () => {
    expect(themes.red.colors.borderSubtle).toBe(RED.ember);
    expect(isRedOrAmber(RED.ember)).toBe(true);
  });

  it('catch what would spoil night vision', () => {
    expect(
      offRedLight(['#FFFFFF', '#ECEEEC', '#8EC5FF', '#4ADE80', '#121614', '#FF4A36', '#FFB000']),
    ).toEqual(['#FFFFFF', '#ECEEEC', '#8EC5FF', '#4ADE80']);
    expect(colorsIn('0 4px 12px rgba(0, 0, 0, 0.55), #0E0303EB')).toEqual(['#0E0303', '#000000']);
    expect(isNearWhite('#F6F7F5')).toBe(true);
    expect(isBlue('#1B5EA6')).toBe(true);
    expect(isBlue('#FF4A36')).toBe(false);
  });
});

// UI Director's review of PR 371 (2026-12-11): while My club shows on a night style the whole
// shell round the map (the sidebar, the topbar, the inset and the tab bar) takes its surfaces'
// theme, so no white topbar slab or light sidebar sits beside a Red light map.
describe('the shell round a night map', () => {
  // What the sidebar and the topbar draw with: the sidebar's own aliases, the inset's card under
  // the topbar, its words and icons, and the divider it shares with the Today panel.
  const SHELL_FILLS = ['sidebar', 'sidebar-accent', 'card', 'background'] as const;
  const SHELL_WORDS = ['sidebar-foreground', 'sidebar-accent-foreground', 'foreground'] as const;
  for (const style of NIGHT_STYLES)
    for (const page of PAGE_THEMES)
      it(`on ${style} under the ${page} page: dark, its words 4.5:1, icons and second lines 3:1`, () => {
        const ui = uiThemes[surfaceTheme(style, page)].colors;
        for (const fill of SHELL_FILLS) {
          expect(isNearWhite(ui[fill])).toBe(false);
          for (const word of SHELL_WORDS)
            expect(contrastRatio(ui[word], ui[fill])).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
          expect(contrastRatio(ui['muted-foreground'], ui[fill])).toBeGreaterThanOrEqual(
            MIN_UI_CONTRAST,
          );
        }
        // The topbar's divider is the Today panel's, one token.
        expect(ui['sidebar-border']).toBe(ui.border);
        if (style === 'redLight') {
          const used = [...SHELL_FILLS, ...SHELL_WORDS, 'muted-foreground', 'border'] as const;
          expect(offRedLight(used.map((name) => ui[name]))).toEqual([]);
        }
      });
});
