// The map styles flat for the aerial only, thumbnails and download styles; the style catalog;
// and public land in the styles.

import { THEME_NAMES } from '@huntclub/design/basemaps';
import { publicLand } from '@huntclub/design/publicLand';
import { BASEMAP_LAYER_IDS, mapTheme } from '../mapStyleChoice';
import {
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  setOverlayOpacity,
  switchOverlay,
  type LayerChoices,
  MAP_STYLES,
  mapStyleEntry,
} from '../mapLayers';
import { serviceCredit, STYLE_TILES, TILE_SERVICES } from '../../tiles/maps';
import { PUBLIC_LAND, PUBLIC_LAND_ARCHIVE_URL } from '../publicLand';
import { OPENFREEMAP_GLYPHS, viaTileHost } from '../../tiles/tileHost';
import {
  basemapStyle,
  basemapThumbName,
  BASEMAP_THUMB_NAMES,
  buildMapStyle,
  canTilt,
  CONTOUR_LAYERS,
  mapStyleThumb,
  PUBLIC_LAND_COLOR,
  PUBLIC_LAND_LAYERS,
  RED_LIGHT_VEIL,
  serviceStyle,
  TILT_HIDDEN_LAYERS,
  type MapStyle,
} from '../mapStyle';

import { hybrid, ids, tilted } from '../../testing/mapStyleFixtures';

describe('the map styles', () => {
  describe('tilted to 3D', () => {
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
});

describe('the map styles', () => {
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

  it("save and draw the vectors under one template that names no weekly build (a saved area's tiles keep their keys)", () => {
    const template = STYLE_TILES.vectors.stableTileUrl;
    // OpenFreeMap's documented alias for its current build.
    expect(template).toMatch(/\/planet\/latest\/\{z\}\/\{x\}\/\{y\}\.pbf$/);
    const saved = serviceStyle('vectors').sources[STYLE_TILES.vectors.source]!;
    const drawn = basemapStyle('topo', { theme: 'dark', tileHost: null }).sources[
      STYLE_TILES.vectors.source
    ]!;
    for (const source of [saved, drawn]) {
      expect(source.tiles).toEqual([template]);
      expect(source).not.toHaveProperty('url');
    }
    // The web still reads OpenFreeMap's TileJSON through the tile host.
    expect(basemapStyle('topo', { theme: 'dark' }).sources[STYLE_TILES.vectors.source]!.url).toBe(
      viaTileHost(STYLE_TILES.vectors.tileUrl),
    );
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

const on = (choices: LayerChoices = DEFAULT_LAYER_CHOICES) =>
  switchOverlay(choices, 'publicLand', true);

const layerPublicLand = (style: MapStyle, id: string) => style.layers.find((l) => l.id === id)!;

describe('public land', () => {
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
});

describe('public land', () => {
  it('washes each parcel 15 to 20% in its class colour and edges it crisp in the whole colour', () => {
    // UI review 2026-12-08: the 39% fill hid the imagery; a light wash and a 1.5 px edge.
    const style = buildMapStyle(on(), { theme: 'dark' });
    const fill = layerPublicLand(style, PUBLIC_LAND_LAYERS.fill);
    const edge = layerPublicLand(style, PUBLIC_LAND_LAYERS.edge);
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
      layerPublicLand(at(step), PUBLIC_LAND_LAYERS.fill).paint!['fill-opacity'] as number;
    expect(fillAt('low')).toBeLessThan(publicLand.fillOpacity);
    expect(fillAt('full')).toBeGreaterThan(publicLand.fillOpacity);
    expect(layerPublicLand(at('low'), PUBLIC_LAND_LAYERS.edge).paint!['line-opacity']).toBeLessThan(
      1,
    );
    expect(layerPublicLand(at('full'), PUBLIC_LAND_LAYERS.edge).paint!['line-opacity']).toBe(1);
  });
});

describe('public land', () => {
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
