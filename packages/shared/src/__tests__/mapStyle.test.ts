import { basemapPalettes, basemapText, THEME_NAMES } from '@huntclub/design/basemaps';

import {
  BASEMAP_LAYER_IDS,
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  MAP_TILE_ORIGINS,
  packBase,
  setOverlayOpacity,
  switchOverlay,
  type LayerChoices,
  MAP_STYLES,
  mapStyleEntry,
  mapTheme,
} from '../mapLayers';
import { serviceCredit, STYLE_TILES, TILE_SERVICES } from '../maps';
import {
  basemapStyle,
  basemapThumbName,
  BASEMAP_THUMB_NAMES,
  buildMapStyle,
  CLUB_PACK_SOURCE,
  clubPackSource,
  canTilt,
  CONTOUR_SOURCE,
  FOREST_PARK_CLASSES,
  GRAIN_SOURCE,
  mapStyleThumb,
  styleSources,
  isLightMap,
  packStyle,
  RED_LIGHT_VEIL,
  serviceStyle,
  STYLE_GLYPHS,
  styleIdFor,
  TILT,
  TILT_HIDDEN_LAYERS,
  type MapStyle,
} from '../mapStyle';

/** A stand-in for the pre-built contour tiles (CONTOUR_SOURCE is null until they ship). */
const PREBUILT_CONTOURS = {
  url: 'pmtiles://https://example.test/contours.pmtiles',
  credits: ['usgs'],
} as const;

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
        const style = buildMapStyle(choices, { theme, tilted: true });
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

  it("put the club's map pack right above the base, under every overlay", () => {
    const pack = { type: 'raster' as const, url: 'pmtiles://file:///pack.pmtiles', tileSize: 256 };
    const style = basemapStyle('hybrid', { theme: 'dark', clubPack: pack });
    expect(style.sources[CLUB_PACK_SOURCE]).toBe(pack);
    expect(ids(style).slice(0, 4)).toEqual(['ground', 'imagery', CLUB_PACK_SOURCE, 'hillshade']);
    const topo = basemapStyle('topo', { theme: 'light', clubPack: pack });
    expect(ids(topo).slice(0, 6)).toEqual([
      'ground',
      'paper-forest',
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
    const low = setOverlayOpacity(DEFAULT_LAYER_CHOICES, 'hillshade', 'low');
    const shade = (c: LayerChoices) =>
      buildMapStyle(c, { theme: 'dark' }).layers.find((l) => l.id === 'hillshade')!.paint!;
    expect(shade(low)['hillshade-exaggeration']).toBeCloseTo(
      basemapPalettes.hybrid.shade.exaggeration * 0.35,
    );
  });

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

  it('give Night Scout a dim elevation grain under its shading, from the same elevation tiles', () => {
    const topo = chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo');
    const night = buildMapStyle(topo, { theme: 'dark' });
    const at = (id: string) => ids(night).indexOf(id);
    expect(at('hillshade-grain')).toBeGreaterThan(-1);
    expect(at('hillshade-grain')).toBeLessThan(at('hillshade'));
    expect(night.layers[at('hillshade-grain')]!.paint).toEqual({
      'raster-opacity': basemapPalettes.nightScout.shade.grain,
      'raster-saturation': -1,
    });
    // The elevation tiles read as a picture: same tiles, so the same host and credit.
    const grain = night.sources[GRAIN_SOURCE]!;
    const dem = night.sources[STYLE_TILES.dem.source]!;
    expect(grain.type).toBe('raster');
    expect(grain.tiles).toEqual(dem.tiles);
    expect(grain.attribution).toBe(dem.attribution);
    expect(grain.encoding).toBeUndefined();
    // Over the lifted ground, which is never the old near-black.
    expect(basemapPalettes.nightScout.ground).not.toBe('#1C231A');
    // Neither the aerial, Topo by day nor red light draws it.
    for (const style of [
      hybrid,
      buildMapStyle(topo, { theme: 'light' }),
      buildMapStyle(topo, { theme: 'red' }),
    ]) {
      expect(ids(style)).not.toContain('hillshade-grain');
      expect(style.sources[GRAIN_SOURCE]).toBeUndefined();
    }
    // Hillshade off: no grain either.
    const flat = buildMapStyle(switchOverlay(topo, 'hillshade', false), { theme: 'dark' });
    expect(ids(flat)).not.toContain('hillshade-grain');
    expect(flat.sources[GRAIN_SOURCE]).toBeUndefined();
  });

  it('leave contours out by default: the USGS image on request, the pre-built tiles from the slot', () => {
    expect(CONTOUR_SOURCE).toBeNull();
    expect(ids(hybrid).some((id) => id.startsWith('contours'))).toBe(false);
    for (const basemap of BASEMAP_LAYER_IDS)
      expect(urls(basemapStyle(basemap, { theme: 'dark' })).join()).not.toContain('carto.');
    // Switched on today: the USGS image export.
    const on = switchOverlay(DEFAULT_LAYER_CHOICES, 'contours', true);
    expect(ids(buildMapStyle(on, { theme: 'dark' }))).toContain('contours');
    expect(styleSources(on).services).toContain('contours');
    // With the pre-built tiles, the same switch draws them instead, labelled, and no export.
    const style = buildMapStyle(on, { theme: 'dark', contours: PREBUILT_CONTOURS });
    expect(style.sources.contours).toEqual({
      type: 'vector',
      url: PREBUILT_CONTOURS.url,
      attribution: serviceCredit(PREBUILT_CONTOURS),
    });
    expect(Object.keys(style.sources)).not.toContain(TILE_SERVICES.contours.source);
    expect(styleSources(on, { contours: PREBUILT_CONTOURS })).toEqual({
      services: styleSources(on).services.filter((id) => id !== 'contours'),
      contours: PREBUILT_CONTOURS,
    });
    // Over the water, under the roads; their labels with the names.
    const at = (id: string) => ids(style).indexOf(id);
    expect(at('contours-minor')).toBeGreaterThan(at('water-creek'));
    expect(at('contours-index')).toBeLessThan(at('roads-track'));
    expect(at('contours-label')).toBeGreaterThan(at('roads-major'));
    // Not drawn while the switch is off (PRESET_CONTOURS puts them in the presets later).
    expect(
      ids(buildMapStyle(DEFAULT_LAYER_CHOICES, { theme: 'dark', contours: PREBUILT_CONTOURS })),
    ).not.toContain('contours-minor');
  });

  describe('tilted to 3D', () => {
    const tilted = basemapStyle('hybrid', { theme: 'dark', tilted: true });

    it('raise Hunt Hybrid on the Terrarium elevation, 1.5 times, seen from 65 degrees', () => {
      // Past MapLibre's 60, where its fog fades in (60 to 70); the gestures may tilt on to 72.
      expect(TILT.pitch).toBe(65);
      expect(TILT.maxPitch).toBe(72);
      expect(TILT.exaggeration).toBe(1.5);
      expect(tilted.terrain).toEqual({ source: TILT.source, exaggeration: 1.5 });
      // Its own source of the hillshade's tiles: the same host, so the CSP needs nothing new.
      const terrain = tilted.sources[TILT.source]!;
      expect(terrain).toEqual(hybrid.sources[STYLE_TILES.dem.source]);
      expect(terrain.type).toBe('raster-dem');
      expect(terrain.encoding).toBe('terrarium');
      expect(urls(tilted).every((url) => MAP_TILE_ORIGINS.some((o) => url.startsWith(o)))).toBe(
        true,
      );
      // Everything else is the flat style's.
      expect(tilted.layers).toEqual(hybrid.layers);
      expect(hybrid.terrain).toBeUndefined();
      expect(hybrid.sky).toBeUndefined();
    });

    it("hang Hybrid's hazy sky over it, fogging the far ridges", () => {
      const { sky } = basemapPalettes.hybrid;
      expect(tilted.sky).toMatchObject({
        'sky-color': sky.sky,
        'horizon-color': sky.horizon,
        'fog-color': sky.fog,
      });
      for (const key of ['sky-horizon-blend', 'horizon-fog-blend', 'fog-ground-blend'])
        expect(tilted.sky![key]).toBeGreaterThan(0);
      // The fog starts well short of the horizon, so the far ridges haze over.
      expect(tilted.sky!['fog-ground-blend']).toBeLessThan(0.3);
    });

    it('tilt only the aerial: Topo, Night Scout and red light stay flat', () => {
      expect(canTilt('hybrid', 'dark')).toBe(true);
      expect(canTilt('hybrid', 'light')).toBe(true);
      expect(canTilt('topo', 'light')).toBe(false);
      expect(canTilt('topo', 'dark')).toBe(false);
      expect(canTilt('hybrid', 'red')).toBe(false);
      const topo = basemapStyle('topo', { theme: 'light', tilted: true });
      expect(topo).toEqual(basemapStyle('topo', { theme: 'light' }));
    });

    it('leave the minor contours out, so only the index lines draw on the raised ground', () => {
      expect(TILT_HIDDEN_LAYERS).toEqual(['contours-minor']);
      const on = switchOverlay(DEFAULT_LAYER_CHOICES, 'contours', true);
      const flat = ids(buildMapStyle(on, { theme: 'dark', contours: PREBUILT_CONTOURS }));
      const tiltedIds = ids(
        buildMapStyle(on, { theme: 'dark', contours: PREBUILT_CONTOURS, tilted: true }),
      );
      expect(flat).toContain('contours-minor');
      expect(tiltedIds).toEqual(flat.filter((id) => id !== 'contours-minor'));
      // The USGS image has no minor layer: tilted, it draws as it does flat.
      expect(ids(buildMapStyle(on, { theme: 'dark', tilted: true }))).toContain('contours');
    });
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

describe('the style catalog', () => {
  it('names every style the picker offers, Night Scout and red light among them', () => {
    expect(MAP_STYLES.map((s) => [s.id, s.label, s.basemap, s.theme])).toEqual([
      ['hybrid', 'Hybrid', 'hybrid', null],
      ['topo', 'Topo', 'topo', null],
      ['aerial', 'Aerial', 'aerial', null],
      ['nightScout', 'Night Scout', 'topo', 'dark'],
      ['redLight', 'Red light', 'topo', 'red'],
    ]);
  });

  it('draws each in its own theme, the app theme for the rest, red light over all', () => {
    expect(mapTheme('dark', 'light')).toBe('dark');
    expect(mapTheme(null, 'light')).toBe('light');
    expect(mapTheme(null, 'red')).toBe('red');
    expect(mapTheme('dark', 'red')).toBe('red');
    // Chosen, each is drawn as the style it names, in a light app and a dark one.
    const named = { nightScout: 'Night Scout', redLight: 'Red light' } as const;
    for (const [id, name] of Object.entries(named)) {
      const entry = mapStyleEntry(id as keyof typeof named);
      for (const app of ['light', 'dark'] as const)
        expect(basemapStyle(entry.basemap, { theme: mapTheme(entry.theme, app) }).name).toBe(name);
    }
  });

  it('gives each a thumbnail that is a real render in every app theme', () => {
    for (const entry of MAP_STYLES)
      for (const theme of THEME_NAMES)
        expect(BASEMAP_THUMB_NAMES).toContain(mapStyleThumb(entry, theme));
    expect(mapStyleThumb(mapStyleEntry('nightScout'), 'light')).toBe('topo-nightScout');
    expect(mapStyleThumb(mapStyleEntry('topo'), 'light')).toBe('topo-topo');
  });
});
