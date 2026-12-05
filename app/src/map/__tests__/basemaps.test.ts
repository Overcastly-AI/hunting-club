// The map style: USGS tiles and overlays, with the club's downloaded map pack over the base.
import {
  BASEMAP_LAYERS,
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  OPACITY_STEP_VALUES,
  OVERLAY_TILES,
  rasterDraws,
  switchOverlay,
} from '@huntclub/shared';

import { CLUB_PACK_SOURCE, BASEMAPS, baseOf, basemapStyle, rasterStyle } from '../basemaps';

const pack = {
  localUri: 'file:///docs/club-map-packs/p1.pmtiles',
  bounds: [-94.1, 45.9, -93.9, 46.1] as [number, number, number, number],
  minZoom: 10,
  maxZoom: 16,
};

it('without a club pack: background and the USGS layer only', () => {
  const style = basemapStyle('topo');
  expect(Object.keys(style.sources)).toEqual([BASEMAPS.topo.source]);
  expect(style.layers.map((l) => l.id)).toEqual(['background', BASEMAPS.topo.source]);
});

it('with a club pack: reads the PMTiles file from the phone, above the USGS layer', () => {
  const style = basemapStyle('topo', pack);
  expect(style.sources[CLUB_PACK_SOURCE]).toEqual({
    type: 'raster',
    url: 'pmtiles://file:///docs/club-map-packs/p1.pmtiles',
    tileSize: 256,
    minzoom: 10,
    maxzoom: 16,
    bounds: [-94.1, 45.9, -93.9, 46.1],
    attribution: BASEMAPS.topo.credit,
  });
  expect(style.layers.map((l) => l.id)).toEqual([
    'background',
    BASEMAPS.topo.source,
    CLUB_PACK_SOURCE,
  ]);
  // The USGS source stays: it fills anything the pack does not cover.
  expect(style.sources[BASEMAPS.topo.source]).toEqual(
    basemapStyle('topo').sources[BASEMAPS.topo.source],
  );
});

it('Hybrid: the catalog preset, its overlays over the aerial, the club pack right above the aerial', () => {
  const style = basemapStyle('hybrid', pack);
  expect(style.layers.map((l) => l.id)).toEqual([
    'background',
    BASEMAPS.aerial.source,
    CLUB_PACK_SOURCE,
    OVERLAY_TILES.hillshade.source,
    OVERLAY_TILES.contours.source,
    OVERLAY_TILES.roads.source,
    // The place names and boundaries over everything, so the aerial shows where the land is.
    OVERLAY_TILES.labels.source,
  ]);
  const layer = (id: string) => style.layers.find((l) => l.id === id);
  for (const add of BASEMAP_LAYERS.hybrid.adds) {
    const paint = add.opacity < 1 ? { paint: { 'raster-opacity': add.opacity } } : {};
    expect(layer(OVERLAY_TILES[add.overlay].source)).toEqual({
      id: OVERLAY_TILES[add.overlay].source,
      type: 'raster',
      source: OVERLAY_TILES[add.overlay].source,
      ...paint,
    });
  }
  // The aerial under them is drawn whole.
  expect(layer(BASEMAPS.aerial.source)).not.toHaveProperty('paint');
  expect(baseOf('hybrid')).toBe('aerial');
});

it('draws the overlays switched on over the basemap, in the shared order', () => {
  let choices = chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo');
  for (const id of ['roads', 'hillshade', 'water'] as const)
    choices = switchOverlay(choices, id, true);
  const style = rasterStyle(rasterDraws(choices));
  expect(style.layers.map((l) => l.id)).toEqual([
    'background',
    BASEMAPS.topo.source,
    OVERLAY_TILES.hillshade.source,
    OVERLAY_TILES.water.source,
    OVERLAY_TILES.roads.source,
  ]);
  // A cached overlay like the basemaps; an export with the tile box MapLibre fills in.
  expect(style.sources[OVERLAY_TILES.hillshade.source]).toEqual({
    type: 'raster',
    tiles: [OVERLAY_TILES.hillshade.tileUrl],
    tileSize: 256,
    maxzoom: 16,
    attribution: OVERLAY_TILES.hillshade.credit,
  });
  expect(style.sources[OVERLAY_TILES.roads.source]).toEqual({
    type: 'raster',
    tiles: [OVERLAY_TILES.roads.tileUrl],
    tileSize: 256,
    minzoom: OVERLAY_TILES.roads.minTileZoom,
    maxzoom: 16,
    attribution: OVERLAY_TILES.roads.credit,
  });
  expect(OVERLAY_TILES.roads.tileUrl).toContain('bbox={bbox-epsg-3857}');
  // The hillshade at its default Low opacity.
  expect(style.layers.find((l) => l.id === OVERLAY_TILES.hillshade.source)).toMatchObject({
    paint: { 'raster-opacity': OPACITY_STEP_VALUES.low },
  });
});
