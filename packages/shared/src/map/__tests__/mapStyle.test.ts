import { basemapPalettes, basemapText } from '@huntclub/design/basemaps';
import { contrastRatio, MIN_TEXT_CONTRAST } from '@huntclub/design/contrast';
import { BASEMAP_LAYER_IDS, styleIdFor } from '../mapStyleChoice';
import {
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  MAP_TILE_ORIGINS,
  packBase,
  setOverlayOpacity,
  switchOverlay,
  type LayerChoices,
} from '../mapLayers';
import { serviceCredit, STYLE_TILES, TILE_SERVICES } from '../../tiles/maps';
import { TILE_HOST } from '../../tiles/tileHost';
import {
  basemapStyle,
  buildMapStyle,
  CLUB_PACK_SOURCE,
  clubPackSource,
  clubPackSourceId,
  isClubPackSource,
  FOREST_PARK_CLASSES,
  isLightMap,
  packStyle,
  RED_LIGHT_VEIL,
  styleGlyphs,
} from '../mapStyle';

import { hybrid, ids, urls } from '../../testing/mapStyleFixtures';

/** Every number a `text-size` can take (a number, or the outputs of a match). */
const sizes = (value: unknown): number[] =>
  typeof value === 'number'
    ? [value]
    : Array.isArray(value)
      ? value.slice(2).filter((v): v is number => typeof v === 'number')
      : [];

describe('the map styles', () => {
  it('draw Hunt Hybrid by default: the aerial, the shading, the water, contours, roads and names', () => {
    expect(buildMapStyle(DEFAULT_LAYER_CHOICES, { theme: 'dark' })).toEqual(hybrid);
    expect(hybrid.name).toBe('Hunt Hybrid');
    expect(Object.keys(hybrid.sources)).toEqual([
      TILE_SERVICES.aerial.source,
      STYLE_TILES.dem.source,
      STYLE_TILES.vectors.source,
      STYLE_TILES.contours.source,
    ]);
    expect(hybrid.glyphs).toBe(styleGlyphs(TILE_HOST));
    expect(ids(hybrid).slice(0, 3)).toEqual(['ground', 'imagery', 'hillshade']);
    // The aerial gets its slight lift, never muddy.
    expect(hybrid.layers[1]!.paint).toEqual({
      'raster-contrast': basemapPalettes.hybrid.imagery.contrast,
      'raster-saturation': basemapPalettes.hybrid.imagery.saturation,
    });
    // Every name is drawn over every line.
    const firstName = hybrid.layers.findIndex((l) => l.type === 'symbol');
    expect(hybrid.layers.slice(firstName).every((l) => l.type === 'symbol')).toBe(true);
    expect(new Set(ids(hybrid)).size).toBe(hybrid.layers.length);
  });

  it('read only the approved hosts, every one allowed by the web CSP, and nothing banned', () => {
    for (const basemap of BASEMAP_LAYER_IDS)
      for (const theme of ['dark', 'light', 'red'] as const) {
        let choices: LayerChoices = chooseBasemap(DEFAULT_LAYER_CHOICES, basemap);
        choices = switchOverlay(switchOverlay(choices, 'publicLand', true), 'contours', true);
        const style = buildMapStyle(choices, { theme, tilted: true });
        for (const url of [...urls(style), style.glyphs!].map((u) =>
          u.replace(/^pmtiles:\/\//, ''),
        )) {
          const origin = new URL(url.replace(/[{}]/g, '')).origin;
          expect(MAP_TILE_ORIGINS).toContain(origin);
          expect(origin).not.toMatch(/arcgisonline|mapbox|maptiler|google|tile\.openstreetmap/i);
        }
      }
  });

  it('never draws a name under 13 px', () => {
    for (const basemap of BASEMAP_LAYER_IDS) {
      const style = basemapStyle(basemap, { theme: 'light' });
      for (const layer of style.layers.filter((l) => l.type === 'symbol'))
        for (const size of sizes(layer.layout?.['text-size']))
          expect(size).toBeGreaterThanOrEqual(basemapText.min);
    }
  });
});

describe('the map styles', () => {
  it('draw Topo as Hunt Topo in daylight, Night Scout in the dark and in red light', () => {
    expect(basemapStyle('topo', { theme: 'light' }).name).toBe('Hunt Topo');
    expect(basemapStyle('topo', { theme: 'dark' }).name).toBe('Night Scout');
    expect(styleIdFor('paper', 'red')).toBe('redLight');
    expect(styleIdFor('imagery', 'light')).toBe('hybrid');
    const topo = basemapStyle('topo', { theme: 'light' });
    expect(topo.layers[0]!.paint).toEqual({ 'background-color': basemapPalettes.topo.ground });
    expect(ids(topo)).toContain('paper-wood');
    // Sage timber where OpenStreetMap maps only the forest's edge (Talladega NF at Cheaha), under
    // the mapped grass and fields: the park layer's forests, filled as the landcover's woods.
    const forest = topo.layers.find((l) => l.id === 'paper-forest')!;
    expect(forest).toMatchObject({ type: 'fill', 'source-layer': 'park' });
    expect(forest.filter).toEqual(['in', ['get', 'class'], ['literal', FOREST_PARK_CLASSES]]);
    expect(forest.paint).toEqual(topo.layers.find((l) => l.id === 'paper-wood')!.paint);
    expect(forest.paint!['fill-color']).toBe(basemapPalettes.topo.cover.wood);
    expect(ids(topo).slice(1, 4)).toEqual(['paper-forest', 'paper-grass', 'paper-wood']);
    expect(Object.keys(topo.sources)).not.toContain(TILE_SERVICES.aerial.source);
    // Only Hunt Topo's paper is light: the club's lines take their stronger stroke there.
    expect(isLightMap('topo', 'light')).toBe(true);
    expect(isLightMap('topo', 'dark')).toBe(false);
    expect(isLightMap('hybrid', 'light')).toBe(false);
  });

  it("draw red light's reds: the imagery greyed under its veil, under the lines and names", () => {
    const style = basemapStyle('hybrid', { theme: 'red' });
    const veil = basemapPalettes.redLight.veil;
    expect(style.layers[1]!.paint).toEqual({
      'raster-saturation': veil.saturation,
      'raster-brightness-max': veil.brightnessMax,
    });
    const at = ids(style).indexOf(RED_LIGHT_VEIL);
    expect(at).toBe(ids(style).indexOf('hillshade') + 1);
    expect(style.layers[at]!.paint).toEqual({
      'background-color': veil.veil,
      'background-opacity': veil.veilOpacity,
    });
    const roads = style.layers.find((l) => l.id === 'roads-major')!;
    expect(roads.paint!['line-color']).toBe(basemapPalettes.redLight.roads.major.line);
    expect(ids(basemapStyle('hybrid', { theme: 'dark' }))).not.toContain(RED_LIGHT_VEIL);
  });
});

describe('the map styles', () => {
  it("put the club's map pack right above the base, under every overlay", () => {
    const pack = { type: 'raster' as const, url: 'pmtiles://file:///pack.pmtiles', tileSize: 256 };
    const style = basemapStyle('hybrid', { theme: 'dark', clubPacks: [pack] });
    expect(style.sources[CLUB_PACK_SOURCE]).toBe(pack);
    expect(ids(style).slice(0, 4)).toEqual(['ground', 'imagery', CLUB_PACK_SOURCE, 'hillshade']);
    const topo = basemapStyle('topo', { theme: 'light', clubPacks: [pack] });
    expect(ids(topo).slice(0, 6)).toEqual([
      'ground',
      'paper-forest',
      'paper-grass',
      'paper-wood',
      CLUB_PACK_SOURCE,
      'hillshade',
    ]);
    // One per property: each above the base, each its own source.
    const two = basemapStyle('hybrid', { theme: 'dark', clubPacks: [pack, pack] });
    expect(ids(two).slice(0, 5)).toEqual([
      'ground',
      'imagery',
      CLUB_PACK_SOURCE,
      clubPackSourceId(1),
      'hillshade',
    ]);
    expect(Object.keys(two.sources).filter(isClubPackSource)).toHaveLength(2);
  });
});

describe('the map styles', () => {
  it("draw a club's Topo pack on Night Scout as a dark night picture, never daylight paper", () => {
    // UAT 2026-12-09: at property zoom the pack covers the map, and Night Scout read as Topo.
    const pack = { type: 'raster' as const, url: 'pmtiles://file:///pack.pmtiles', tileSize: 256 };
    const packPaint = (theme: 'light' | 'dark') =>
      basemapStyle('topo', { theme, clubPacks: [pack] }).layers.find(
        (l) => l.id === CLUB_PACK_SOURCE,
      )!.paint!;
    const night = packPaint('dark');
    // MapLibre draws each channel v as min + v * (max - min) (0 and 1 when unset): white paper
    // comes out at the brightness max, the pack's black ink at the brightness min.
    const level = (key: string, unset: number) => (night[key] as number | undefined) ?? unset;
    const grey = (v: number) =>
      `#${Math.round(v * 255)
        .toString(16)
        .padStart(2, '0')
        .repeat(3)}`;
    const paper = grey(level('raster-brightness-max', 1));
    const { nightScout } = basemapPalettes;
    const glow = (hex: string) => contrastRatio(hex, '#000000');
    // The paper goes no brighter than Night Scout's own timber, and its names read on it.
    expect(glow(paper)).toBeLessThanOrEqual(glow(nightScout.cover.wood));
    expect(contrastRatio(nightScout.label.text, paper)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    // Reversed, so the pack's own lines and names (its contours offline) read light on it.
    expect(level('raster-brightness-min', 0)).toBeGreaterThan(level('raster-brightness-max', 1));
    // Hunt Topo by day keeps the aerial's lift.
    expect(packPaint('light')).toEqual({
      'raster-contrast': basemapPalettes.hybrid.imagery.contrast,
      'raster-saturation': basemapPalettes.hybrid.imagery.saturation,
    });
  });
});

describe('the map styles', () => {
  it('read a club pack within its own bounds and zooms, credited as its basemap', () => {
    const extent = { bounds: [-86, 33, -85, 34] as const, minZoom: 10, maxZoom: 16 };
    const web = clubPackSource(
      { ...extent, bounds: [...extent.bounds] },
      { tiles: ['pmtiles:///packs/c/p.pmtiles/{z}/{x}/{y}'] },
      serviceCredit(TILE_SERVICES.aerial),
    );
    expect(web).toEqual({
      type: 'raster',
      tiles: ['pmtiles:///packs/c/p.pmtiles/{z}/{x}/{y}'],
      tileSize: 256,
      // The pack's map zooms, as the tile zooms its archive holds (a level deeper, to USGS's 16).
      minzoom: 11,
      maxzoom: 16,
      bounds: [-86, 33, -85, 34],
      attribution: 'USDA, USGS The National Map',
    });
    // With no layer choices (the sign-in backdrop): the pack on its ground, no tile host at all.
    const backdrop = packStyle('imagery', { theme: 'dark', clubPacks: [web] });
    expect(ids(backdrop)).toEqual(['ground', CLUB_PACK_SOURCE]);
    expect(Object.keys(backdrop.sources)).toEqual([CLUB_PACK_SOURCE]);
    expect(ids(packStyle('imagery', { theme: 'dark' }))).toEqual(['ground']);
    const dim = packStyle('imagery', { theme: 'dark', clubPacks: [web], opacity: 0.45 });
    expect(dim.layers[1]!.paint).toMatchObject({ 'raster-opacity': 0.45 });
    expect(packBase('aerial')).toBe('imagery');
    expect(packBase('topo')).toBe('paper');
  });

  it('scale an overlay by its opacity step', () => {
    const low = setOverlayOpacity(DEFAULT_LAYER_CHOICES, 'hillshade', 'low');
    const shade = (c: LayerChoices) =>
      buildMapStyle(c, { theme: 'dark' }).layers.find((l) => l.id === 'hillshade')!.paint!;
    expect(shade(low)['hillshade-exaggeration']).toBeCloseTo(
      basemapPalettes.hybrid.shade.exaggeration * 0.35,
    );
  });
});

describe('the map styles', () => {
  describe('the shading by default (UI Director, 2026-12-06)', () => {
    const shade = (c: LayerChoices, theme: 'dark' | 'light' = 'dark') =>
      buildMapStyle(c, { theme }).layers.find((l) => l.id === 'hillshade')?.paint;

    it('is on in Hybrid, Topo and Night Scout at the palette strength of the reference sheet', () => {
      expect(shade(DEFAULT_LAYER_CHOICES)!['hillshade-exaggeration']).toBe(
        basemapPalettes.hybrid.shade.exaggeration,
      );
      const topo = chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo');
      expect(shade(topo, 'light')!['hillshade-exaggeration']).toBe(
        basemapPalettes.topo.shade.exaggeration,
      );
      expect(shade(topo, 'dark')!['hillshade-exaggeration']).toBe(
        basemapPalettes.nightScout.shade.exaggeration,
      );
      // Sample strength: visible over the aerial (0.3 barely showed), deep in Night Scout.
      expect(basemapPalettes.hybrid.shade.exaggeration).toBeGreaterThanOrEqual(0.5);
      expect(basemapPalettes.topo.shade.exaggeration).toBeGreaterThanOrEqual(0.5);
      expect(basemapPalettes.nightScout.shade.exaggeration).toBeGreaterThanOrEqual(0.9);
      // The plain aerial draws none until it is switched on.
      expect(shade(chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial'))).toBeUndefined();
    });

    it('is never drawn fainter by switching Hillshade on', () => {
      for (const basemap of BASEMAP_LAYER_IDS)
        for (const theme of ['dark', 'light'] as const) {
          const off = chooseBasemap(DEFAULT_LAYER_CHOICES, basemap);
          const before = shade(off, theme)?.['hillshade-exaggeration'] ?? 0;
          const after = shade(switchOverlay(off, 'hillshade', true), theme)![
            'hillshade-exaggeration'
          ];
          expect(after).toBeGreaterThanOrEqual(before as number);
        }
    });
  });
});
