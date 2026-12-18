// The map styles' terrain: the elevation grain, contours, tile hosts and tilting to 3D.

import { basemapPalettes, basemapText, THEME_NAMES } from '@huntclub/design/basemaps';
import { BASEMAP_LAYER_IDS } from '../mapStyleChoice';
import {
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  MAP_TILE_ORIGINS,
  switchOverlay,
} from '../mapLayers';
import { CONTOUR_ARCHIVE_URL, CONTOURS } from '../contours';
import { serviceCredit, STYLE_TILES, TILE_SERVICES } from '../../tiles/maps';
import { OPENFREEMAP_GLYPHS, TILE_HOST, upstreamOf } from '../../tiles/tileHost';
import {
  basemapStyle,
  buildMapStyle,
  CONTOUR_LABEL_ZOOM,
  CONTOUR_LAYERS,
  GRAIN_SOURCE,
  styleSources,
  TILT,
  TILT_HIDDEN_LAYERS,
  type MapStyle,
} from '../mapStyle';

import { hybrid, ids, tilted, urls } from '../../testing/mapStyleFixtures';

const at = (style: MapStyle, id: string) => ids(style).indexOf(id);

const layer = (style: MapStyle, id: string) => style.layers.find((l) => l.id === id)!;

const ft = (n: number) => ['==', ['%', ['get', 'ele_ft'], n], 0];

describe('the map styles', () => {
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
});

describe('the map styles', () => {
  describe('the contours', () => {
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
  });
});

describe('the map styles', () => {
  describe('the contours', () => {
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
  });
});

describe('the map styles', () => {
  describe('the contours', () => {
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
});

describe('the map styles', () => {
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
      // The phone reads the vectors by their build-less template; the web, our TileJSON copy.
      expect(upUrl).toBe(TILE_SERVICES[id].stableTileUrl ?? TILE_SERVICES[id].tileUrl);
      if (id !== 'vectors') expect(upstreamOf(webUrl!)).toBe(upUrl);
    }
  });
});

describe('the map styles', () => {
  describe('tilted to 3D', () => {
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
  });
});
