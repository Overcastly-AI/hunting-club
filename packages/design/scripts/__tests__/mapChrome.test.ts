// The map chrome spec, a legend's head and the footer's scale backing. The rest of the map chrome by
// feature: mapCoverage, mapLines, mapLabels, mapStandLabels, mapZoneLabels*, mapHunterLabels*,
// mapLargeText*, mapSheet*, mapSheetNames*, mapPicker*, mapOpenMap*, mapSideSheet* and mapScaleNames.
import { mapPictures, stylePictures } from '../../src/colors';
import { BASEMAP_STYLE_IDS } from '../../src/basemaps';
import {
  DARK_GROUNDS,
  footerContrast,
  footerMatchesStyle,
  over,
  TOPO_GROUNDS,
} from '../../src/testing';
import { blendOver, contrastRatio, MIN_TEXT_CONTRAST } from '../../src/contrast';
import { rootVariablesCss } from '../../src/css';
import { mapChromeVariables } from '../../src/mapChromeCss';
import { SHORT_MEDIA } from '../../src/cssTokens';
import { HUD_ALPHA, MAP_BACKING_ALPHA, themes } from '../../src/theme';
import { THEME_NAMES } from '../../src/themeNames';
import { fontSize, fontWeight } from '../../src/type';
import { mapChrome } from '../../src/mapChrome';
import { radii, sizes } from '../../src/sizes';
import { backing } from './helpers/mapChrome';

/** A `#RRGGBBAA` colour. */
const HEX_ALPHA = /^#[0-9A-F]{8}$/i;

describe('mapChrome spec', () => {
  it('keeps every target at the 48px minimum', () => {
    expect(mapChrome.pill.height).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(mapChrome.stack.button).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(mapChrome.sheet.handleZone).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(mapChrome.sheet.detents.peek).toBeGreaterThanOrEqual(mapChrome.sheet.handleZone);
  });

  it('orders the detents', () => {
    const { half, full } = mapChrome.sheet.detents;
    expect(half).toBeGreaterThan(0);
    expect(full).toBeGreaterThan(half);
    expect(full).toBeLessThan(1);
  });

  it('is in the generated CSS, with the fade instant under reduced motion', () => {
    expect(mapChromeVariables()['--map-chrome-pill-max-width']).toBe('300px');
    expect(mapChromeVariables()['--map-chrome-fade']).toBe('150ms');
    const css = rootVariablesCss();
    expect(css).toContain('--map-chrome-sheet-peek: 56px;');
    // A phone on its side takes the short peek, and the side sheet's full, from the same constants.
    expect(css).toContain(
      `@media ${SHORT_MEDIA} { :root { --map-chrome-sheet-peek: 48px; --map-chrome-sheet-half: 75%; --map-chrome-sheet-full: 100%; } }`,
    );
    expect(mapChromeVariables()['--map-chrome-sheet-side-width']).toBe('360px');
    expect(css).toMatch(/prefers-reduced-motion[^}]*--map-chrome-fade: 0ms/);
  });

  it('draws stand labels as 13px semibold text on a 3px halo, 6px from a 28px marker', () => {
    const { marker, gap, text, maxHeight } = mapChrome.labels;
    expect(text.size).toBe(fontSize.mapLabelMin);
    expect(text.size).toBeGreaterThanOrEqual(13);
    expect(text.weight).toBe(fontWeight.semiBold);
    // Redesign spec 2: a 3 px halo, the one value the app's text shadow uses too.
    expect(text.halo).toBe(3);
    expect(text.halo).toBe(sizes.mapHaloWidth);
    expect([marker, gap]).toEqual([mapChrome.markers.stand.size, 6]);
    expect(marker).toBe(28);
    expect(marker).toBeLessThan(sizes.minTapTarget);
    expect(text.size + 2 * text.halo).toBeLessThanOrEqual(maxHeight);
    // No theme colour of its own: the map style's picture draws it (`stylePictures`, below).
    expect(mapChrome.labels.text).not.toHaveProperty('color');
  });
});

describe("a legend's head (its name and the safety note)", () => {
  const { head } = mapChrome.legend;

  it('is the HUD, the theme plate at HUD_ALPHA, so the app and the web draw one surface', () => {
    expect(head.surface).toBe('hud');
    for (const theme of [themes.dark, themes.light])
      expect(over(theme.effects[head.surface], '#000000')).toBe(
        blendOver(theme.colors.plate, '#000000', HUD_ALPHA),
      );
    expect(mapChromeVariables()['--map-chrome-legend-head-pad']).toBe(`${head.pad}px`);
  });

  it.each(['dark', 'light'] as const)(
    'reads at 4.5:1 or better over every basemap, light and dark, in the %s theme',
    (name) => {
      const theme = themes[name];
      for (const ground of [...TOPO_GROUNDS, ...DARK_GROUNDS])
        expect(
          contrastRatio(theme.colors[head.ink], over(theme.effects[head.surface], ground)),
        ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    },
  );
});

const alpha = (rgba: string) => parseInt(rgba.slice(7, 9), 16) / 255;

describe("the footer's scale backing (UI Director's review, 2026-12-10)", () => {
  it('pads the bar and its length 4 px on a small radius, the credit 8 px clear of it', () => {
    expect(backing.pad).toBe(4);
    expect(backing.radius).toBe(radii.sm);
    expect(mapChrome.footer.gap).toBeGreaterThanOrEqual(8);
  });

  it.each(BASEMAP_STYLE_IDS)(
    "is translucent on %s: the style picture's halo at MAP_BACKING_ALPHA",
    (style) => {
      expect(MAP_BACKING_ALPHA).toBeLessThan(HUD_ALPHA);
      const picture = stylePictures[style];
      expect(picture.backing).toMatch(HEX_ALPHA);
      expect(picture.backing.slice(0, 7)).toBe(picture.halo);
      expect(alpha(picture.backing)).toBeCloseTo(MAP_BACKING_ALPHA, 2);
    },
  );

  // UI Director's review of #367 (2026-12-11): the web drew the daylight theme's light plate
  // and white halo on Night Scout and Red light. The footer follows the style, not the theme.
  it.each(BASEMAP_STYLE_IDS)(
    'draws a backing and halo of its own lightness on %s, its words 4.5:1 over every ground',
    (style) => {
      const picture = stylePictures[style];
      expect(footerMatchesStyle(picture, style)).toBe(true);
      expect(footerContrast(picture, style)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(contrastRatio(picture.text, picture.halo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    },
  );

  it("keeps the theme's own map picture where no style is given (the app off a map)", () => {
    for (const name of THEME_NAMES) {
      const picture = mapPictures[name];
      expect(picture.backing.slice(0, 7)).toBe(picture.halo);
      expect(alpha(picture.backing)).toBeCloseTo(MAP_BACKING_ALPHA, 2);
    }
  });
});
