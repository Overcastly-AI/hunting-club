// My club's map footer line (docs/DESIGN.md "Map chrome"): the scale bar on its backing, the
// credit and Map data in Layers, and every word on the map drawn in the map style's picture.
import {
  MAP_STYLE_ATTRIBUTE,
  MIN_TEXT_CONTRAST,
  THEME_ATTRIBUTE,
  contrastRatio,
  mapChrome,
  mapPictures,
  stylePictures,
  uiThemeCss,
  type BasemapStyleId,
} from '@huntclub/design';
import { footerContrast, footerMatchesStyle, wordMatchesStyle } from '@huntclub/design/testing';
import {
  BASEMAPS,
  CLUB_MAP_LAYER_CHOICES,
  CREDIT_WORDS,
  DEFAULT_LAYER_CHOICES,
  MAP_DATA_WORDS,
  MAP_STYLES,
  chooseBasemap,
  chooseMapStyle,
  creditLine,
  creditWords,
  layerAttribution,
  mapAttribution,
  mapCredits,
  mapStyleIdOf,
  mapTheme,
} from '@huntclub/shared';
import { propertyLineLayers } from '@huntclub/shared/clubLayers';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { haloText } from '../map/classes';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import { slot } from '../map/slots';
import { LAYERS_STORAGE_KEY } from '../map/storedMapStyle';
import { renderSignedIn } from '../testing/app';
import { creditOf, shownCredit } from '../testing/credit';
import { groundLoaded } from '../testing/fakeGround';
import {
  desktop,
  inPageTheme,
  layersPanel,
  openLayers,
  storeLayers,
  stylePictureVariables,
  textDrawnAt,
} from '../testing/mapChrome';
import { stubPointerEvents } from '../testing/mapPointer';

stubPointerEvents();

it("draws the club's zones and property line in the chosen style's theme, not the page's", async () => {
  storeLayers(chooseMapStyle(DEFAULT_LAYER_CHOICES, 'redLight'));
  await renderSignedIn();
  const { style } = await groundLoaded();
  const line = style.layers.filter((l) => l.id.startsWith(CLUB_LAYER_IDS.line));
  expect(line.length).toBeGreaterThan(0);
  expect(line.map((l) => l.paint!['line-color'])).toEqual(
    propertyLineLayers(CLUB_LAYER_IDS.line, mapPictures.red.line).map(
      (l) => l.paint!['line-color'],
    ),
  );
  expect(mapPictures.red.line).not.toEqual(mapPictures.dark.line);
});

describe('Map data', () => {
  it('keeps Map data to one line until asked, with no signal badges on the web', async () => {
    const hybrid = chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid');
    localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(hybrid));
    await renderSignedIn();
    openLayers();
    localStorage.removeItem(LAYERS_STORAGE_KEY);
    const panel = layersPanel();
    const data = panel.querySelector<HTMLElement>(slot('mapData'))!;
    expect(data.textContent).toContain(`Map data: ${creditLine(mapCredits(hybrid))}`);
    const full = within(data).getByText(layerAttribution(hybrid));
    expect(full.hidden).toBe(true);
    const show = within(data).getByRole('button', { name: MAP_DATA_WORDS.show });
    expect(show.getAttribute('class')).toContain('h-12');
    fireEvent.click(show);
    expect(full.hidden).toBe(false);
    expect(
      within(data).getByRole('button', { name: MAP_DATA_WORDS.hide }).getAttribute('aria-expanded'),
    ).toBe('true');
    // The web is online by nature: no Offline or Needs signal chip anywhere (UI Director,
    // 2026-12-06: a yellow chip on every row read as an error).
    expect(panel.querySelector('[data-slot="badge"]')).toBeNull();
    expect(panel.textContent).not.toMatch(/Needs signal|Offline/);
  });
});

describe('the credit', () => {
  it('credits every source drawn on the map, the pack once, every part under Map data', async () => {
    // Hunt Topo, with the club's Topo pack drawn under it (the sample club's ready pack).
    const topo = chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo');
    storeLayers(topo);
    await renderSignedIn();
    // The whole credit where the map has room (the short one where not: the next test).
    await waitFor(() => expect(shownCredit()).toEqual(creditOf(topo, BASEMAPS.topo, 'full')));
    expect(shownCredit()!.text).toBe(
      'OpenFreeMap © OpenMapTiles © OpenStreetMap, Tilezen, USGS The National Map',
    );
    // One tap away (Layers), Map data credits the pack too, in full.
    openLayers();
    const data = document.querySelector<HTMLElement>(slot('mapData'))!;
    expect(data.textContent).toContain(
      `Map data: ${creditLine(mapCredits(topo, { pack: BASEMAPS.topo }))}`,
    );
    const full = mapAttribution(topo, BASEMAPS.topo);
    expect(full).toContain(BASEMAPS.topo.attribution);
    expect(within(data).getByText(full).hidden).toBe(true);
  });

  it("measures the footer's own words: the short credit where the whole one does not fit, else the info button", async () => {
    desktop();
    try {
      textDrawnAt(12);
      const { unmount } = await renderSignedIn();
      await waitFor(() =>
        expect(shownCredit(document)).toEqual(creditOf(CLUB_MAP_LAYER_CHOICES, null, 'short')),
      );
      unmount();
      // Too wide even for the short credit on its one line: "©" and an info button listing every credit.
      textDrawnAt(200);
      await renderSignedIn();
      const info = await screen.findByRole('button', { name: CREDIT_WORDS.button });
      expect(info.closest(slot('credit'))!.getAttribute('data-credit')).toBe('collapsed');
      expect(info.textContent).toContain(CREDIT_WORDS.mark);
      fireEvent.click(info);
      for (const words of creditWords(mapCredits(CLUB_MAP_LAYER_CHOICES), 'full'))
        expect(screen.getByText(words)).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

it('backs the scale bar and its length on the map backing, the credit 8 px clear of it', async () => {
  desktop();
  textDrawnAt(7);
  await renderSignedIn();
  const { pad, radius } = mapChrome.scale.backing;
  const backing = await waitFor(() => document.querySelector(slot('scaleBacking'))!);
  // The map style's picture (`--map-style-backing`), never a raw colour, on a small radius.
  expect(backing.getAttribute('class')).toBe('fill-(--map-style-backing)');
  expect(backing.getAttribute('fill')).toBeNull();
  expect(Number(backing.getAttribute('rx'))).toBe(radius);
  expect(Number(backing.getAttribute('x'))).toBe(-pad);
  const footer = document.querySelector(slot('footer'))!;
  const [label, credit] = [...footer.querySelectorAll('text')];
  // Round the bar and its length, `pad` px past the length's end.
  const labelEnd = Number(label!.getAttribute('x')) + label!.textContent.length * 7;
  const right = -pad + Number(backing.getAttribute('width'));
  expect(right).toBe(labelEnd + pad);
  // The credit starts `footer.gap` (8 px) past the backing.
  expect(Number(credit!.getAttribute('x')) - right).toBe(mapChrome.footer.gap);
  expect(mapChrome.footer.gap).toBeGreaterThanOrEqual(8);
});

/** The bar, its length and the credit draw in the style's picture, never the theme's. */
function expectFooterInStylePicture(backing: Element, style: BasemapStyleId) {
  const footer = document.querySelector(slot('footer'))!;
  expect(backing.getAttribute('class')).toBe('fill-(--map-style-backing)');
  const [halo, bar] = [...footer.querySelectorAll('path')];
  expect(halo!.getAttribute('class')).toContain('stroke-(--map-style-halo)');
  expect(bar!.getAttribute('class')).toContain('stroke-(--map-style-text)');
  for (const text of footer.querySelectorAll('text:not([visibility])'))
    for (const name of haloText.split(' '))
      expect(text.getAttribute('class')!.split(' ')).toContain(name);
  expect(footer.innerHTML).not.toMatch(/map-halo|foreground|map-backing/);
  // What those variables are under the box's style (design css.ts `mapStyleCss`).
  const drawn = stylePictureVariables(style);
  const picture = stylePictures[style];
  expect(drawn).toEqual({
    text: picture.text,
    halo: picture.halo,
    quiet: picture.quiet,
    backing: picture.backing,
  });
  expect(contrastRatio(picture.quiet, picture.halo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  expect(footerMatchesStyle(drawn, style)).toBe(true);
  expect(footerContrast(drawn, style)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
}

/**
 * Every word on the map (stand, zone and property names) is the same ink on the same halo (UI
 * Director, 2026-12-11: stand names in Red light by day kept a white halo).
 */
function expectNamesInStylePicture(box: Element, style: BasemapStyleId) {
  const drawn = stylePictureVariables(style);
  const names = [...box.querySelectorAll(`${slot('standLabel')}, ${slot('zoneLabel')}`)];
  expect(names.length).toBeGreaterThan(0);
  for (const name of names) {
    const classes = name.getAttribute('class')!.split(' ');
    // A closed stand's name is the style's quieter ink, on the same halo.
    const closed = !!name.closest('[data-closed]');
    for (const part of haloText.split(' '))
      expect(classes).toContain(
        closed && part.startsWith('fill-') ? 'fill-(--map-style-quiet)' : part,
      );
  }
  expect(box.querySelector('[class*="map-halo"]')).toBeNull();
  expect(wordMatchesStyle(drawn, style)).toBe(true);
  expect(contrastRatio(drawn.text, drawn.halo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
}

// UI Director's review of #367 (2026-12-11): in the daylight theme the footer drew Night Scout's
// and Red light's scale on the theme's light plate with white halos. Every style, in both page
// themes: the footer takes the style's picture, dark on a dark style, light on Topo's paper.
describe.each(['dark', 'light'] as const)('in the %s page theme', (pageTheme) => {
  it.each(MAP_STYLES.map((entry) => [entry.label, entry] as const))(
    "draws the footer and every name on %s in that style's picture, 4.5:1 or better",
    async (_label, entry) => {
      const choices = chooseMapStyle(DEFAULT_LAYER_CHOICES, entry.id);
      storeLayers(choices);
      inPageTheme(pageTheme);
      await renderSignedIn();
      const backing = await waitFor(() => document.querySelector(slot('scaleBacking'))!);
      const style = backing.closest(slot('map'))!.getAttribute(MAP_STYLE_ATTRIBUTE)!;
      expect(style).toBe(mapStyleIdOf(choices, pageTheme));
      expectFooterInStylePicture(backing, style as BasemapStyleId);
      const box = backing.closest(slot('map'))!;
      expectNamesInStylePicture(box, style as BasemapStyleId);
      // The stands' plates and icons on the ground take the style's theme, which the page's
      // stylesheet declares (red light's too, though never a page theme on the web).
      const theme = mapTheme(choices.styleTheme, pageTheme);
      expect(box.querySelector(slot('ground'))!.getAttribute(THEME_ATTRIBUTE)).toBe(theme);
      expect(uiThemeCss()).toContain(`[${THEME_ATTRIBUTE}="${theme}"] {`);
    },
  );
});
