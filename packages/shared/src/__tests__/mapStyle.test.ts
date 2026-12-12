import { basemapPalettes, basemapText, THEME_NAMES } from '@huntclub/design/basemaps';
import { contrastRatio, MIN_TEXT_CONTRAST } from '@huntclub/design/contrast';
import { publicLand } from '@huntclub/design/publicLand';

import { BASEMAP_LAYER_IDS, mapTheme, styleIdFor } from '../mapStyleChoice';
import {
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  MAP_TILE_ORIGINS,
  packBase,
  setOverlayOpacity,
  switchOverlay,
  type LayerChoices,
  MAP_STYLES,
  mapStyleEntry,
} from '../mapLayers';
import { CONTOUR_ARCHIVE_URL, CONTOURS } from '../contours';
import { serviceCredit, STYLE_TILES, TILE_SERVICES } from '../maps';
import { PUBLIC_LAND, PUBLIC_LAND_ARCHIVE_URL } from '../publicLand';
import { OPENFREEMAP_GLYPHS, TILE_HOST, upstreamOf } from '../tileHost';
import {
  basemapStyle,
  basemapThumbName,
  BASEMAP_THUMB_NAMES,
  buildMapStyle,
  CLUB_PACK_SOURCE,
  clubPackSource,
  clubPackSourceId,
  isClubPackSource,
  canTilt,
  CONTOUR_LABEL_ZOOM,
  CONTOUR_LAYERS,
  FOREST_PARK_CLASSES,
  GRAIN_SOURCE,
  mapStyleThumb,
  styleSources,
  isLightMap,
  packStyle,
  PUBLIC_LAND_COLOR,
  PUBLIC_LAND_LAYERS,
  RED_LIGHT_VEIL,
  serviceStyle,
  styleGlyphs,
  TILT,
  TILT_HIDDEN_LAYERS,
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

  describe('the contours', () => {
    const at = (style: MapStyle, id: string) => ids(style).indexOf(id);
    const layer = (style: MapStyle, id: string) => style.layers.find((l) => l.id === id)!;
    const ft = (n: number) => ['==', ['%', ['get', 'ele_ft'], n], 0];

    it('draw in every style by default, from our archive on the tile host', () => {
      for (const basemap of ['hybrid', 'topo'] as const)
        for (const theme of THEME_NAMES)
          expect(ids(basemapStyle(basemap, { theme }))).toContain(CONTOUR_LAYERS.index);
      expect(hybrid.sources[STYLE_TILES.contours.source]).toEqual({
        type: 'vector',
        url: `pmtiles://${CONTOUR_ARCHIVE_URL}`,
        minzoom: CONTOURS.minTileZoom,
        maxzoom: CONTOURS.maxTileZoom,
        attribution: serviceCredit(STYLE_TILES.contours),
      });
      // No USGS image of them any more.
      for (const basemap of BASEMAP_LAYER_IDS)
        expect(urls(basemapStyle(basemap, { theme: 'dark' })).join()).not.toContain('carto.');
      // The app reads its other tiles upstream; the contours are only ever ours.
      const app = basemapStyle('hybrid', { theme: 'dark', tileHost: null });
      expect(app.sources[STYLE_TILES.contours.source]).toEqual(
        hybrid.sources[STYLE_TILES.contours.source],
      );
      // Switched off, gone.
      const off = switchOverlay(DEFAULT_LAYER_CHOICES, 'contours', false);
      expect(
        ids(buildMapStyle(off, { theme: 'dark' })).some((id) => id.startsWith('contours')),
      ).toBe(false);
      expect(styleSources(off)).not.toContain('contours');
    });

    it('draw 200 ft lines, 40 ft from zoom 13, then 20 ft and 100 ft from zoom 15', () => {
      expect(layer(hybrid, CONTOUR_LAYERS.minor)).toMatchObject({
        'source-layer': 'contour',
        minzoom: CONTOURS.minorZoom,
        maxzoom: 15,
        filter: ['all', ft(40), ['!', ft(200)]],
      });
      expect(CONTOURS.minorZoom).toBe(13);
      // Below zoom 12 every second index line (400 ft) only, so zoom 10 and 11 are no mat.
      expect(layer(hybrid, CONTOUR_LAYERS.index)).toMatchObject({
        maxzoom: 15,
        filter: ['step', ['zoom'], ft(400), CONTOURS.wideZoom, ft(200)],
      });
      expect(CONTOURS.wideZoom).toBe(12);
      // Index lines draw at every zoom out to the archive's first tiles: no minzoom of their own.
      expect(layer(hybrid, CONTOUR_LAYERS.index).minzoom).toBeUndefined();
      expect(layer(hybrid, CONTOUR_LAYERS.minorClose)).toMatchObject({
        minzoom: 15,
        filter: ['all', ft(20), ['!', ft(100)]],
      });
      expect(layer(hybrid, CONTOUR_LAYERS.indexClose)).toMatchObject({
        minzoom: 15,
        filter: ft(100),
      });
      // The intervals are the shared constants the build tiles by.
      expect(CONTOURS.intervals).toEqual({
        wide: { index: 400 },
        far: { minor: 40, index: 200 },
        close: { minor: 20, index: 100 },
      });
    });

    it("label the index lines in feet, 2,200', never under 13 px", () => {
      const far = layer(hybrid, CONTOUR_LAYERS.label);
      const close = layer(hybrid, CONTOUR_LAYERS.labelClose);
      expect(far).toMatchObject({ minzoom: CONTOUR_LABEL_ZOOM, maxzoom: 15, filter: ft(200) });
      expect(close).toMatchObject({ minzoom: 15, filter: ft(100) });
      for (const l of [far, close]) {
        expect(l.layout!['text-field']).toEqual([
          'concat',
          ['number-format', ['get', 'ele_ft'], { locale: 'en-US' }],
          "'",
        ]);
        expect(l.layout!['symbol-placement']).toBe('line');
        expect(l.layout!['text-size']).toBeGreaterThanOrEqual(basemapText.min);
      }
    });

    it("in each palette's colours: Hybrid's cream and gold, Topo's browns, Night Scout's ambers", () => {
      for (const [basemap, theme, palette] of [
        ['hybrid', 'dark', basemapPalettes.hybrid],
        ['topo', 'light', basemapPalettes.topo],
        ['topo', 'dark', basemapPalettes.nightScout],
        ['topo', 'red', basemapPalettes.redLight],
      ] as const) {
        const style = basemapStyle(basemap, { theme });
        expect(layer(style, CONTOUR_LAYERS.minor).paint!['line-color']).toBe(palette.contour.minor);
        // One layer definition: every style's minor lines start at the same zoom.
        expect(layer(style, CONTOUR_LAYERS.minor).minzoom).toBe(CONTOURS.minorZoom);
        expect(layer(style, CONTOUR_LAYERS.label).minzoom).toBe(CONTOUR_LABEL_ZOOM);
        expect(layer(style, CONTOUR_LAYERS.indexClose).paint!['line-color']).toBe(
          palette.contour.index,
        );
        expect(layer(style, CONTOUR_LAYERS.label).paint!['text-color']).toBe(palette.contour.label);
      }
    });

    it('draw over the water and under the roads, their labels with the names', () => {
      expect(at(hybrid, CONTOUR_LAYERS.minor)).toBeGreaterThan(at(hybrid, 'water-creek'));
      expect(at(hybrid, CONTOUR_LAYERS.indexClose)).toBeLessThan(at(hybrid, 'roads-track'));
      expect(at(hybrid, CONTOUR_LAYERS.minor)).toBeLessThan(at(hybrid, CONTOUR_LAYERS.index));
      expect(at(hybrid, CONTOUR_LAYERS.label)).toBeGreaterThan(at(hybrid, 'roads-major'));
    });
  });

  it('read the tile host, or with no host (the app) every mirrored tile from its upstream', () => {
    const app = basemapStyle('hybrid', { theme: 'dark', tileHost: null });
    expect(app.glyphs).toBe(OPENFREEMAP_GLYPHS);
    expect(upstreamOf(hybrid.glyphs!)).toBe(OPENFREEMAP_GLYPHS);
    for (const id of ['aerial', 'dem', 'vectors'] as const) {
      const web = hybrid.sources[TILE_SERVICES[id].source]!;
      const upstream = app.sources[TILE_SERVICES[id].source]!;
      const [webUrl] = urls({ ...hybrid, sources: { s: web } });
      const [upUrl] = urls({ ...app, sources: { s: upstream } });
      expect(webUrl!.startsWith(`${TILE_HOST}/`)).toBe(true);
      expect(upUrl).toBe(TILE_SERVICES[id].tileUrl);
      // The vectors' TileJSON is our copy; every other URL mirrors its upstream path.
      if (id !== 'vectors') expect(upstreamOf(webUrl!)).toBe(upUrl);
    }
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
      expect(
        urls(tilted).every((url) =>
          MAP_TILE_ORIGINS.some((o) => url.replace(/^pmtiles:\/\//, '').startsWith(o)),
        ),
      ).toBe(true);
      // Everything else is the flat style's, less the minor contours.
      expect(tilted.layers).toEqual(
        hybrid.layers.filter((l) => !TILT_HIDDEN_LAYERS.includes(l.id)),
      );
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
      expect(TILT_HIDDEN_LAYERS).toEqual([CONTOUR_LAYERS.minor, CONTOUR_LAYERS.minorClose]);
      const flat = ids(hybrid);
      expect(flat).toEqual(expect.arrayContaining([...TILT_HIDDEN_LAYERS]));
      expect(ids(tilted)).toEqual(flat.filter((id) => !TILT_HIDDEN_LAYERS.includes(id)));
      expect(ids(tilted)).toContain(CONTOUR_LAYERS.index);
      expect(ids(tilted)).toContain(CONTOUR_LAYERS.indexClose);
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
    // As the app reads them (upstream), and never the contours' archive.
    expect(serviceStyle('aerial').sources[TILE_SERVICES.aerial.source]!.tiles).toEqual([
      TILE_SERVICES.aerial.tileUrl,
    ]);
    const vectors = serviceStyle('vectors');
    expect(Object.keys(vectors.sources)).toContain(STYLE_TILES.vectors.source);
    expect(Object.keys(vectors.sources)).not.toContain(STYLE_TILES.contours.source);
    expect(vectors.glyphs).toBe(OPENFREEMAP_GLYPHS);
    expect(() => serviceStyle('contours')).toThrow();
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

describe('public land', () => {
  const on = (choices: LayerChoices = DEFAULT_LAYER_CHOICES) =>
    switchOverlay(choices, 'publicLand', true);
  const layer = (style: MapStyle, id: string) => style.layers.find((l) => l.id === id)!;

  it('reads our vector archive on the tile host, on the web and in the app alike', () => {
    const web = buildMapStyle(on(), { theme: 'dark' });
    const source = {
      type: 'vector',
      url: `pmtiles://${PUBLIC_LAND_ARCHIVE_URL}`,
      minzoom: PUBLIC_LAND.minTileZoom,
      maxzoom: PUBLIC_LAND.maxTileZoom,
      attribution: serviceCredit(STYLE_TILES.publicLand),
    };
    expect(web.sources[STYLE_TILES.publicLand.source]).toEqual(source);
    const app = buildMapStyle(on(), { theme: 'dark', tileHost: null });
    expect(app.sources[STYLE_TILES.publicLand.source]).toEqual(source);
    // Off, not read at all.
    expect(Object.keys(hybridOff().sources)).not.toContain(STYLE_TILES.publicLand.source);
  });

  it('washes each parcel 15 to 20% in its class colour and edges it crisp in the whole colour', () => {
    // UI review 2026-12-08: the 39% fill hid the imagery; a light wash and a 1.5 px edge.
    const style = buildMapStyle(on(), { theme: 'dark' });
    const fill = layer(style, PUBLIC_LAND_LAYERS.fill);
    const edge = layer(style, PUBLIC_LAND_LAYERS.edge);
    for (const l of [fill, edge])
      expect(l).toMatchObject({
        source: STYLE_TILES.publicLand.source,
        'source-layer': PUBLIC_LAND.sourceLayer,
      });
    // Medium, the layer's default: the wash at 15 to 20%, the edge whole.
    expect(fill).toMatchObject({ type: 'fill' });
    expect(fill.paint).toEqual({
      'fill-color': PUBLIC_LAND_COLOR,
      'fill-opacity': publicLand.fillOpacity,
    });
    expect(publicLand.fillOpacity).toBeGreaterThanOrEqual(0.15);
    expect(publicLand.fillOpacity).toBeLessThanOrEqual(0.2);
    expect(edge).toMatchObject({ type: 'line' });
    expect(edge.paint).toEqual({
      'line-color': PUBLIC_LAND_COLOR,
      'line-width': 1.5,
      'line-opacity': 1,
    });
    // Low dims both; Full strengthens the wash, the edge already whole.
    const at = (step: 'low' | 'full') =>
      buildMapStyle(setOverlayOpacity(on(), 'publicLand', step), { theme: 'dark' });
    const fillAt = (step: 'low' | 'full') =>
      layer(at(step), PUBLIC_LAND_LAYERS.fill).paint!['fill-opacity'] as number;
    expect(fillAt('low')).toBeLessThan(publicLand.fillOpacity);
    expect(fillAt('full')).toBeGreaterThan(publicLand.fillOpacity);
    expect(layer(at('low'), PUBLIC_LAND_LAYERS.edge).paint!['line-opacity']).toBeLessThan(1);
    expect(layer(at('full'), PUBLIC_LAND_LAYERS.edge).paint!['line-opacity']).toBe(1);
  });

  it('draws lowest of the overlays, right over the base, and under red light veil', () => {
    for (const basemap of BASEMAP_LAYER_IDS) {
      const style = buildMapStyle(on(chooseBasemap(DEFAULT_LAYER_CHOICES, basemap)), {
        theme: 'red',
      });
      const list = ids(style);
      const fill = list.indexOf(PUBLIC_LAND_LAYERS.fill);
      expect(list[fill + 1]).toBe(PUBLIC_LAND_LAYERS.edge);
      expect(fill).toBeLessThan(list.indexOf(RED_LIGHT_VEIL));
      for (const id of ['hillshade', 'water-fill', CONTOUR_LAYERS.index, 'roads-major'])
        if (list.includes(id)) expect(fill).toBeLessThan(list.indexOf(id));
    }
  });
});

function hybridOff(): MapStyle {
  return buildMapStyle(DEFAULT_LAYER_CHOICES, { theme: 'dark' });
}
