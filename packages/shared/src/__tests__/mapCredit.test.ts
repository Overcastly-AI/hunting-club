import { basemapText } from '@huntclub/design/basemaps';

import {
  creditLine,
  creditWords,
  CREDIT_FIT,
  creditHasInfo,
  estimateCreditWidth,
  fitCredit,
  mapCredits,
} from '../mapCredit';
import {
  BASEMAP_LAYER_IDS,
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  DRAWN_OVERLAY_IDS,
  switchOverlay,
  type LayerChoices,
} from '../mapLayers';
import { BASEMAPS, CREDIT_IDS, MAP_CREDITS } from '../maps';

/** Every drawn overlay on, over a basemap. */
const everything = (basemap: (typeof BASEMAP_LAYER_IDS)[number]): LayerChoices =>
  DRAWN_OVERLAY_IDS.reduce(
    (c, id) => switchOverlay(c, id, true),
    chooseBasemap(DEFAULT_LAYER_CHOICES, basemap),
  );

const CONTOURS = { url: 'pmtiles://https://example.test/c.pmtiles', credits: ['usgs'] } as const;

describe('the map credit', () => {
  it('credits the sources drawn now, each once, bottom first', () => {
    expect(mapCredits(DEFAULT_LAYER_CHOICES)).toEqual(['usda', 'usgs', 'tilezen', 'openfreemap']);
    expect(mapCredits(chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo'))).toEqual([
      'openfreemap',
      'tilezen',
    ]);
    expect(mapCredits(chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial'))).toEqual(['usda', 'usgs']);
    // An overlay switched on adds its credit; switched off, it is gone.
    const land = switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true);
    expect(mapCredits(land)).toContain('padus');
    expect(mapCredits(switchOverlay(land, 'publicLand', false))).not.toContain('padus');
  });

  it('never lists USGS twice: tilted, with a pack, with contours and every layer on', () => {
    const credits = mapCredits(everything('hybrid'), {
      pack: BASEMAPS.aerial,
      tilted: true,
      contours: CONTOURS,
    });
    expect(new Set(credits).size).toBe(credits.length);
    for (const form of ['full', 'short'] as const) {
      const line = creditLine(credits, form);
      expect(line.match(/USGS(?! PAD-US)/g)).toHaveLength(1);
    }
    expect(creditLine(credits, 'short')).toBe('USGS, PAD-US, © OpenMapTiles © OSM contributors');
  });

  it('adds the terrain while tilted and the pack, only where they are drawn', () => {
    const aerial = chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial');
    expect(mapCredits(aerial, { tilted: true })).toEqual(['usda', 'usgs', 'tilezen']);
    expect(
      mapCredits(chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo'), { pack: BASEMAPS.topo }),
    ).toEqual(['openfreemap', 'tilezen', 'usgs']);
    // A map of the club's pack alone: the pack's credit; nothing drawn, nothing credited.
    expect(mapCredits(null, { pack: BASEMAPS.aerial })).toEqual(['usda', 'usgs']);
    expect(mapCredits(null)).toEqual([]);
  });

  it('keeps every credit the short form leaves out in the full one', () => {
    for (const id of CREDIT_IDS) expect(MAP_CREDITS[id].full.length).toBeGreaterThan(0);
    const credits = mapCredits(everything('hybrid'));
    expect(creditWords(credits, 'full')).toHaveLength(credits.length);
    // OpenMapTiles' CC-BY terms: "© OpenMapTiles © OpenStreetMap contributors" on the map.
    expect(creditWords(credits, 'short')).toContain('© OpenMapTiles © OSM contributors');
  });
});

describe('fitting the credit', () => {
  const hybrid = mapCredits(DEFAULT_LAYER_CHOICES);
  /** A measure of 7 px a character: every width below is easy to read off. */
  const seven = (text: string) => text.length * 7;

  it('draws at the map text size, at most two lines', () => {
    expect(CREDIT_FIT.px).toBe(basemapText.min);
    expect(CREDIT_FIT.px).toBeGreaterThanOrEqual(13);
    expect(CREDIT_FIT.maxLines).toBe(2);
  });

  it('takes the whole credit on one line where it fits (a desktop)', () => {
    const fit = fitCredit(hybrid, 1000, seven);
    expect(fit).toEqual({ form: 'full', lines: [creditLine(hybrid, 'full')] });
  });

  it('then the short one on one line, then either over two lines, then collapses', () => {
    const short = creditLine(hybrid, 'short');
    // A short credit leaves room for its info button.
    expect(fitCredit(hybrid, seven(short) + CREDIT_FIT.info, seven)).toEqual({
      form: 'short',
      lines: [short],
    });
    expect(fitCredit(hybrid, seven(short), seven).lines).toHaveLength(2);
    // Topo's short credit is near its whole one: over two lines the whole one wins.
    const topo = mapCredits(chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo'));
    expect(fitCredit(topo, 200, seven)).toEqual({
      form: 'full',
      lines: ['OpenFreeMap © OpenMapTiles ©', 'OpenStreetMap, Tilezen'],
    });
    const shortTwo = fitCredit(hybrid, 250, seven);
    expect(shortTwo).toEqual({
      form: 'short',
      lines: ['USGS, © OpenMapTiles © OSM', 'contributors'],
    });
    expect(fitCredit(hybrid, 60, seven)).toEqual({ form: 'collapsed', lines: [] });
  });

  it('offers every credit in full by an info button wherever the line is not whole', () => {
    expect(creditHasInfo(fitCredit(hybrid, 1000, seven))).toBe(false);
    expect(creditHasInfo(fitCredit(hybrid, 250, seven))).toBe(true);
    expect(creditHasInfo(fitCredit(hybrid, 60, seven))).toBe(true);
  });

  it('fits every layer on at a 390 px phone, flat and tilted, never past its width', () => {
    // The room on a 390 px map: less the insets, and flat the scale and its length (~130 px).
    for (const basemap of BASEMAP_LAYER_IDS)
      for (const tilted of [false, true]) {
        const room = 390 - 2 * 12 - (tilted ? 0 : 130);
        const credits = mapCredits(everything(basemap), { tilted, contours: CONTOURS });
        const fit = fitCredit(credits, room);
        expect(fit.form).not.toBe('collapsed');
        expect(fit.lines.length).toBeLessThanOrEqual(CREDIT_FIT.maxLines);
        for (const line of fit.lines) expect(estimateCreditWidth(line)).toBeLessThanOrEqual(room);
        // The info button fits after a short credit's last line.
        const last = fit.lines[fit.lines.length - 1];
        if (creditHasInfo(fit) && last)
          expect(estimateCreditWidth(last) + CREDIT_FIT.info).toBeLessThanOrEqual(room);
      }
  });

  it('draws nothing where nothing is credited', () => {
    expect(fitCredit([], 100)).toEqual({ form: 'full', lines: [] });
  });
});
