import { BASEMAPS, STYLE_TILES, TILE_SERVICES, USGS_BASEMAP_ORIGIN } from '../../tiles/maps';
import {
  CLUB_MAP_LAYER_CHOICES,
  BASEMAP_LAYERS,
  DEFAULT_LAYER_CHOICES,
  MAP_LAYER_GROUPS,
  MAP_LAYERS,
  NEEDS_SIGNAL_BADGE,
  OFFLINE_BADGE,
  OVERLAY_IDS,
  OVERLAY_LAYERS,
  baseOf,
  bytesPerSquareMile,
  chooseBasemap,
  isDefaultLayerChoices,
  layerBadge,
  layerInfoLines,
  layerPicker,
  MAP_TILE_ORIGINS,
  parseLayerChoices,
  DRAWN_OVERLAY_IDS,
  OVERLAY_SERVICES,
  mapDraws,
  resetLayerChoices,
  savedServices,
  switchOverlay,
} from '../mapLayers';
import { BASEMAP_LAYER_IDS } from '../mapStyleChoice';
import { TILE_HOST, viaTileHost } from '../../tiles/tileHost';

describe('the map layer catalog', () => {
  it('holds every layer once, in the picker group order', () => {
    const ids = MAP_LAYERS.map((layer) => layer.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([
      ...BASEMAP_LAYER_IDS,
      'labels',
      'publicLand',
      'roads',
      'water',
      'contours',
      'hillshade',
      'scent',
      'stands',
      'areas',
      'hunters',
    ]);
    const groups = MAP_LAYERS.map((layer) => MAP_LAYER_GROUPS.indexOf(layer.group));
    expect(groups).toEqual([...groups].sort((a, b) => a - b));
  });

  it('gives every layer a label, a source line, Info words, a vintage and a plan', () => {
    for (const layer of MAP_LAYERS) {
      expect(layer.label).toMatch(/^[A-Z].*[a-z]/); // mixed case, never all caps
      expect(layer.sourceLine.length).toBeGreaterThan(0);
      for (const text of Object.values(layer.info)) expect(text.length).toBeGreaterThan(0);
      expect(layer.vintage.length).toBeGreaterThan(0);
      expect(['free', 'club']).toContain(layer.plan);
    }
  });
});

describe('the map layer catalog', () => {
  it('makes Hybrid the aerial and Topo the paper, each with the shading, water, roads and names', () => {
    expect(BASEMAP_LAYER_IDS).toEqual(['hybrid', 'topo', 'aerial']);
    expect(BASEMAP_LAYERS.aerial.label).toBe(BASEMAPS.aerial.label);
    // State and county lines and the names of places too, so an admin can find the land.
    const preset = ['hillshade', 'water', 'contours', 'roads', 'labels'];
    expect(BASEMAP_LAYERS.hybrid).toMatchObject({ base: 'imagery', adds: preset });
    expect(BASEMAP_LAYERS.topo).toMatchObject({ base: 'paper', adds: preset });
    expect(BASEMAP_LAYERS.aerial).toMatchObject({ base: 'imagery', adds: [] });
    // A club pack and an old saved area are USGS rasters: the aerial under Hybrid, Topo's own.
    expect(baseOf('hybrid')).toBe('aerial');
    expect(baseOf('topo')).toBe('topo');
    // Hybrid's Map data line names each service's credit in full.
    expect(BASEMAP_LAYERS.hybrid.attribution).toBe(
      [
        BASEMAPS.aerial.attribution,
        STYLE_TILES.dem.attribution,
        STYLE_TILES.vectors.attribution,
        STYLE_TILES.contours.attribution,
      ].join(' '),
    );
    // Attribution is complete: USGS, the Tilezen list, OpenFreeMap, OpenMapTiles and OpenStreetMap.
    for (const credit of ['USGS', 'Tilezen', 'OpenFreeMap', 'OpenMapTiles', 'OpenStreetMap'])
      expect(BASEMAP_LAYERS.hybrid.attribution).toContain(credit);
    expect(OVERLAY_LAYERS.publicLand.attribution).toContain('PAD-US');
  });

  it('never fades people or stands: club areas and the raster overlays offer opacity', () => {
    const withOpacity = OVERLAY_IDS.filter((id) => OVERLAY_LAYERS[id].defaultOpacity !== null);
    expect(withOpacity).toEqual([
      'areas',
      'labels',
      'publicLand',
      'roads',
      'water',
      'contours',
      'hillshade',
    ]);
    // Full: the presets' own strength, so switching the shading on never draws it fainter.
    expect(OVERLAY_LAYERS.hillshade.defaultOpacity).toBe('full');
    expect(OVERLAY_LAYERS.contours.defaultOpacity).toBe('full');
    expect(OVERLAY_LAYERS.publicLand.defaultOpacity).toBe('medium');
  });
});

describe('the map layer catalog', () => {
  it('makes each drawn overlay from the service it reads: free, off to start, offline when cached', () => {
    expect(DRAWN_OVERLAY_IDS).toEqual([
      'publicLand',
      'hillshade',
      'water',
      'contours',
      'roads',
      'labels',
    ]);
    const entries = DRAWN_OVERLAY_IDS.map((id) => {
      const layer = OVERLAY_LAYERS[id];
      const service = TILE_SERVICES[OVERLAY_SERVICES[id]];
      expect(layer.attribution).toBe(service.attribution);
      expect(layer).toMatchObject({ plan: 'free', web: true, defaultOn: false });
      return [id, layer.group, OVERLAY_SERVICES[id], layer.offline];
    });
    expect(entries).toEqual([
      ['publicLand', 'hunting', 'publicLand', 'club-pack'],
      ['hillshade', 'terrain', 'dem', 'pack'],
      ['water', 'hunting', 'vectors', 'pack'],
      ['contours', 'terrain', 'contours', 'club-pack'],
      ['roads', 'hunting', 'vectors', 'pack'],
      ['labels', 'hunting', 'vectors', 'pack'],
    ]);
    expect(OVERLAY_LAYERS.publicLand.label).toBe(TILE_SERVICES.publicLand.label);
    // Our own contours, read from the tile host (live on the phone; a club pack carries them).
    expect(OVERLAY_LAYERS.contours.label).toBe('Contours');
    expect(OVERLAY_LAYERS.contours.label).toBe(TILE_SERVICES.contours.label);
    expect(savedServices(OVERLAY_LAYERS.contours)).toEqual([]);
    // Our archives badge Offline where a club pack's extract of them is saved, else Needs signal
    // with no signal; cached ones Offline once saved.
    expect(layerBadge(OVERLAY_LAYERS.publicLand, true, 'app', false)).toBe(OFFLINE_BADGE);
    expect(layerBadge(OVERLAY_LAYERS.publicLand, false, 'app', false)).toBe(NEEDS_SIGNAL_BADGE);
    expect(layerBadge(OVERLAY_LAYERS.hillshade, true, 'app', false)).toBe(OFFLINE_BADGE);
    expect(layerBadge(OVERLAY_LAYERS.hillshade, false, 'app', false)).toBe(NEEDS_SIGNAL_BADGE);
    expect(layerInfoLines(OVERLAY_LAYERS.publicLand).find((l) => l.term === 'Offline')!.text).toBe(
      'Where the club map is saved on the phone. Elsewhere it needs signal.',
    );
  });
});

describe('the map layer catalog', () => {
  it('writes an Info sheet with the size of a square mile for a basemap', () => {
    const lines = layerInfoLines(BASEMAP_LAYERS.topo);
    expect(lines.map((l) => l.term)).toEqual([
      'What it shows',
      'Why it matters',
      'Source',
      'Data date',
      'Accuracy',
      'Offline',
      'Map data',
    ]);
    expect(lines.find((l) => l.term === 'Offline')!.text).toMatch(
      /^Yes, once saved on the phone: about [\d.]+ (MB|KB) per square mile \(640 acres\)\.$/,
    );
    // Hybrid saves the aerial, the elevation and the vectors; the public land archive is live only.
    expect(savedServices(BASEMAP_LAYERS.hybrid)).toEqual(['aerial', 'dem', 'vectors']);
    expect(savedServices(BASEMAP_LAYERS.topo)).toEqual(['vectors', 'dem']);
    expect(savedServices(OVERLAY_LAYERS.water)).toEqual(['vectors']);
    expect(savedServices(OVERLAY_LAYERS.publicLand)).toEqual([]);
    expect(bytesPerSquareMile(['aerial', 'dem'])).toBe(
      bytesPerSquareMile(['aerial']) + bytesPerSquareMile(['dem']),
    );
    // Topo is the smallest download of the basemaps.
    const size = (id: 'hybrid' | 'topo' | 'aerial') =>
      bytesPerSquareMile(savedServices(BASEMAP_LAYERS[id]));
    expect(size('topo')).toBeLessThan(size('aerial'));
    expect(size('topo')).toBeLessThan(size('hybrid'));
    // A square mile stays well inside a phone download (docs: 640 acres within 25 MB).
    expect(bytesPerSquareMile(savedServices(BASEMAP_LAYERS.hybrid))).toBeLessThan(25 * 1024 ** 2);
    expect(
      layerInfoLines(OVERLAY_LAYERS.hillshade).find((l) => l.term === 'Offline')!.text,
    ).toMatch(/^Yes, once saved on the phone: about [\d.]+ (MB|KB) per square mile/);
    // Club layers have no data credit and always work with no signal.
    const stands = layerInfoLines(OVERLAY_LAYERS.stands);
    expect(stands.map((l) => l.term)).not.toContain('Map data');
    expect(stands.find((l) => l.term === 'Offline')!.text).toBe('Yes. It works with no signal.');
  });
});

describe('the map layer catalog', () => {
  it('allows the tile host alone in the web CSP: it mirrors every tile a layer draws', () => {
    expect(MAP_TILE_ORIGINS).toEqual([TILE_HOST]);
    for (const service of Object.values(TILE_SERVICES)) {
      const url = viaTileHost(service.tileUrl);
      // The USGS topo raster is a club pack's base only, built server side, never in a browser.
      if (service.id === 'topo') expect(url.startsWith(USGS_BASEMAP_ORIGIN)).toBe(true);
      else expect(MAP_TILE_ORIGINS).toContain(new URL(url.replace(/[{}]/g, '')).origin);
    }
  });
});

describe('places and boundaries', () => {
  const layer = OVERLAY_LAYERS.labels;

  it('is a free OpenStreetMap overlay in Hunting, saved with a download, drawn on top', () => {
    expect(layer).toMatchObject({
      kind: 'overlay',
      group: 'hunting',
      label: 'Places and boundaries',
      offline: 'pack',
      plan: 'free',
      web: true,
      defaultOn: false,
      defaultOpacity: 'full',
      legend: null,
    });
    expect(DRAWN_OVERLAY_IDS.at(-1)).toBe('labels');
    // Its Info never mistakes a county line or a forest edge for a property line or public land.
    expect(layer.info.accuracy).toContain('not property lines');
    expect(layer.info.accuracy).toContain('no sign of public land');
  });

  it('is part of Hybrid, on the Map tab and the club maps alike', () => {
    expect(mapDraws(chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid')).at(-1)).toEqual({
      part: 'labels',
      opacity: 1,
    });
    expect(mapDraws(CLUB_MAP_LAYER_CHOICES).map((d) => d.part)).toContain('labels');
  });
});

describe('the club map defaults', () => {
  it('open on Hybrid, as every map does, with the overlays as the catalog says', () => {
    expect(DEFAULT_LAYER_CHOICES.basemap).toBe('hybrid');
    expect(CLUB_MAP_LAYER_CHOICES).toEqual(DEFAULT_LAYER_CHOICES);
  });

  it('are what Reset to default, a fresh record and the picker go back to', () => {
    const topo = switchOverlay(chooseBasemap(CLUB_MAP_LAYER_CHOICES, 'topo'), 'water', true);
    expect(isDefaultLayerChoices(topo, CLUB_MAP_LAYER_CHOICES)).toBe(false);
    const reset = resetLayerChoices(topo, CLUB_MAP_LAYER_CHOICES);
    expect(reset).toEqual({ ...CLUB_MAP_LAYER_CHOICES, recent: ['water'] });
    expect(isDefaultLayerChoices(reset, CLUB_MAP_LAYER_CHOICES)).toBe(true);
    // The Map tab opens the same way.
    expect(isDefaultLayerChoices(reset)).toBe(true);
    expect(parseLayerChoices(null, CLUB_MAP_LAYER_CHOICES)).toEqual(CLUB_MAP_LAYER_CHOICES);
    expect(parseLayerChoices({ basemap: 'topo' }, CLUB_MAP_LAYER_CHOICES).basemap).toBe('topo');
    const options = { surface: 'app', defaults: CLUB_MAP_LAYER_CHOICES } as const;
    expect(layerPicker(CLUB_MAP_LAYER_CHOICES, options).canReset).toBe(false);
    expect(layerPicker(topo, options).canReset).toBe(true);
    expect(layerPicker(CLUB_MAP_LAYER_CHOICES, { surface: 'app' }).canReset).toBe(false);
  });
});
