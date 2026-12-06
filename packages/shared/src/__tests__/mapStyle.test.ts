import { basemapPalettes, basemapText } from '@huntclub/design/basemaps';

import {
  BASEMAP_LAYER_IDS,
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  MAP_TILE_ORIGINS,
  packBase,
  switchOverlay,
  type LayerChoices,
} from '../mapLayers';
import { STYLE_TILES, TILE_SERVICES } from '../maps';
import {
  basemapStyle,
  basemapThumbName,
  BASEMAP_THUMB_NAMES,
  buildMapStyle,
  CLUB_PACK_SOURCE,
  clubPackSource,
  CONTOUR_SOURCE,
  isLightMap,
  packStyle,
  RED_LIGHT_VEIL,
  serviceStyle,
  STYLE_GLYPHS,
  styleIdFor,
  type MapStyle,
} from '../mapStyle';

const ids = (style: MapStyle) => style.layers.map((l) => l.id);
const urls = (style: MapStyle) =>
  Object.values(style.sources).flatMap((s) => [
    ...((s.tiles as string[] | undefined) ?? []),
    ...(typeof s.url === 'string' ? [s.url] : []),
  ]);

/** Every number a `text-size` can take (a number, or the outputs of a match). */
const sizes = (value: unknown): number[] =>
  typeof value === 'number'
    ? [value]
    : Array.isArray(value)
      ? value.slice(2).filter((v): v is number => typeof v === 'number')
      : [];

describe('the map styles', () => {
  const hybrid = basemapStyle('hybrid', { theme: 'dark' });

  it('draw Hunt Hybrid by default: the aerial, the shading, the water, roads and names', () => {
    expect(buildMapStyle(DEFAULT_LAYER_CHOICES, { theme: 'dark' })).toEqual(hybrid);
    expect(hybrid.name).toBe('Hunt Hybrid');
    expect(Object.keys(hybrid.sources)).toEqual([
      TILE_SERVICES.aerial.source,
      STYLE_TILES.dem.source,
      STYLE_TILES.vectors.source,
    ]);
    expect(hybrid.glyphs).toBe(STYLE_GLYPHS);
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
        const style = buildMapStyle(choices, { theme });
        for (const url of [...urls(style), style.glyphs ?? STYLE_GLYPHS]) {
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

  it('draw Topo as Hunt Topo in daylight, Night Scout in the dark and in red light', () => {
    expect(basemapStyle('topo', { theme: 'light' }).name).toBe('Hunt Topo');
    expect(basemapStyle('topo', { theme: 'dark' }).name).toBe('Night Scout');
    expect(styleIdFor('paper', 'red')).toBe('redLight');
    expect(styleIdFor('imagery', 'light')).toBe('hybrid');
    const topo = basemapStyle('topo', { theme: 'light' });
    expect(topo.layers[0]!.paint).toEqual({ 'background-color': basemapPalettes.topo.ground });
    expect(ids(topo)).toContain('paper-wood');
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

  it("put the club's map pack right above the base, under every overlay", () => {
    const pack = { type: 'raster' as const, url: 'pmtiles://file:///pack.pmtiles', tileSize: 256 };
    const style = basemapStyle('hybrid', { theme: 'dark', clubPack: pack });
    expect(style.sources[CLUB_PACK_SOURCE]).toBe(pack);
    expect(ids(style).slice(0, 4)).toEqual(['ground', 'imagery', CLUB_PACK_SOURCE, 'hillshade']);
    const topo = basemapStyle('topo', { theme: 'light', clubPack: pack });
    expect(ids(topo).slice(0, 5)).toEqual([
      'ground',
      'paper-grass',
      'paper-wood',
      CLUB_PACK_SOURCE,
      'hillshade',
    ]);
  });

  it('read a club pack within its own bounds and zooms, credited as its basemap', () => {
    const extent = { bounds: [-86, 33, -85, 34] as const, minZoom: 10, maxZoom: 16 };
    const web = clubPackSource(
      { ...extent, bounds: [...extent.bounds] },
      { tiles: ['pmtiles:///packs/c/p.pmtiles/{z}/{x}/{y}'] },
      TILE_SERVICES.aerial.credit,
    );
    expect(web).toEqual({
      type: 'raster',
      tiles: ['pmtiles:///packs/c/p.pmtiles/{z}/{x}/{y}'],
      tileSize: 256,
      minzoom: 10,
      maxzoom: 16,
      bounds: [-86, 33, -85, 34],
      attribution: TILE_SERVICES.aerial.credit,
    });
    // With no layer choices (the sign-in backdrop): the pack on its ground, no tile host at all.
    const backdrop = packStyle('imagery', { theme: 'dark', clubPack: web });
    expect(ids(backdrop)).toEqual(['ground', CLUB_PACK_SOURCE]);
    expect(Object.keys(backdrop.sources)).toEqual([CLUB_PACK_SOURCE]);
    expect(ids(packStyle('imagery', { theme: 'dark' }))).toEqual(['ground']);
    const dim = packStyle('imagery', { theme: 'dark', clubPack: web, opacity: 0.45 });
    expect(dim.layers[1]!.paint).toMatchObject({ 'raster-opacity': 0.45 });
    expect(packBase('aerial')).toBe('imagery');
    expect(packBase('topo')).toBe('paper');
  });

  it('scale an overlay by its opacity step', () => {
    const low = switchOverlay(DEFAULT_LAYER_CHOICES, 'hillshade', true);
    const shade = (c: LayerChoices) =>
      buildMapStyle(c, { theme: 'dark' }).layers.find((l) => l.id === 'hillshade')!.paint!;
    expect(shade(low)['hillshade-exaggeration']).toBeCloseTo(
      basemapPalettes.hybrid.shade.exaggeration * 0.35,
    );
    expect(shade(DEFAULT_LAYER_CHOICES)['hillshade-exaggeration']).toBe(
      basemapPalettes.hybrid.shade.exaggeration,
    );
  });

  it('leave contours out until the pre-built tiles ship, then draw them labelled from the slot', () => {
    expect(CONTOUR_SOURCE).toBeNull();
    expect(ids(hybrid).some((id) => id.startsWith('contours'))).toBe(false);
    const on = switchOverlay(DEFAULT_LAYER_CHOICES, 'contours', true);
    // Switched on today: the USGS export.
    expect(ids(buildMapStyle(on, { theme: 'dark' }))).toContain('contours');
    const contours = {
      url: 'pmtiles://https://example.test/contours.pmtiles',
      attribution: 'USGS',
    };
    const style = buildMapStyle(on, { theme: 'dark', contours });
    expect(style.sources.contours).toEqual({ type: 'vector', ...contours });
    expect(ids(style)).toEqual(
      expect.arrayContaining(['contours-minor', 'contours-index', 'contours-label']),
    );
    expect(Object.keys(style.sources)).not.toContain(TILE_SERVICES.contours.source);
  });

  it('name one thumbnail per basemap and style', () => {
    expect(basemapThumbName('hybrid', 'light')).toBe('hybrid-hybrid');
    expect(basemapThumbName('topo', 'dark')).toBe('topo-nightScout');
    expect(basemapThumbName('topo', 'red')).toBe('topo-redLight');
    expect([...BASEMAP_THUMB_NAMES].sort()).toEqual([
      'aerial-hybrid',
      'aerial-redLight',
      'hybrid-hybrid',
      'hybrid-redLight',
      'topo-nightScout',
      'topo-redLight',
      'topo-topo',
    ]);
  });

  it('give each saved service a style of its own for the phone to download', () => {
    expect(Object.keys(serviceStyle('aerial').sources)).toEqual([TILE_SERVICES.aerial.source]);
    expect(serviceStyle('dem').layers.map((l) => l.type)).toEqual(['hillshade']);
    const vectors = serviceStyle('vectors');
    expect(Object.keys(vectors.sources)).toContain(STYLE_TILES.vectors.source);
    expect(vectors.glyphs).toBe(STYLE_GLYPHS);
  });
});
