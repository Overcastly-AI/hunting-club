import { PUBLIC_LAND_CLASSES, publicLand } from '@huntclub/design/publicLand';

import {
  BASEMAPS,
  OVERLAY_TILES,
  PUBLIC_LAND_MANAGERS,
  thumbTileUrl,
  TILE_SERVICES,
  tileUrl,
  tileXY,
  USGS_BASEMAP_ORIGIN,
  USGS_MAX_TILE_ZOOM,
} from '../maps';
import {
  APP_ONLY_NOTE,
  BASEMAP_LAYER_IDS,
  CLUB_MAP_LAYER_CHOICES,
  BASEMAP_LAYERS,
  DEFAULT_LAYER_CHOICES,
  MAP_LAYER_GROUPS,
  MAP_LAYERS,
  NEEDS_SIGNAL_BADGE,
  OFFLINE_BADGE,
  OPACITY_STEP_VALUES,
  OVERLAY_IDS,
  OVERLAY_LAYERS,
  RECENT_LIMIT,
  baseOf,
  bytesPerSquareMile,
  cachedOverlaysDrawn,
  chooseBasemap,
  hideLegend,
  legendToggleHint,
  openLegend,
  toggleLegend,
  isDefaultLayerChoices,
  keepHiddenLegends,
  LEGEND_WORDS,
  mapLegends,
  showLegend,
  layerAttribution,
  layerBadge,
  layerCredit,
  layerInfoLines,
  layerPicker,
  MAP_TILE_ORIGINS,
  OVERLAY_LIMIT_PROMPT,
  overlayOpacity,
  overlaysToMakeRoom,
  parseLayerChoices,
  RASTER_DRAW_ORDER,
  RASTER_OVERLAY_IDS,
  RASTER_OVERLAY_LIMIT,
  rasterDraws,
  resetLayerChoices,
  savedServices,
  setOverlayOpacity,
  swapOverlay,
  switchOverlay,
  type LayerChoices,
} from '../mapLayers';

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
      expect(layer.label).toMatch(/^[A-Z][a-z]/); // mixed case, never all caps
      expect(layer.sourceLine.length).toBeGreaterThan(0);
      for (const text of Object.values(layer.info)) expect(text.length).toBeGreaterThan(0);
      expect(layer.vintage.length).toBeGreaterThan(0);
      expect(['free', 'club']).toContain(layer.plan);
    }
  });

  it('names the basemaps from BASEMAPS, and makes Hybrid the aerial with hillshade, contours, roads and place names', () => {
    expect(BASEMAP_LAYERS.aerial.label).toBe(BASEMAPS.aerial.label);
    expect(BASEMAP_LAYERS.topo.label).toBe(BASEMAPS.topo.label);
    expect(BASEMAP_LAYERS.hybrid.draws).toEqual([{ basemap: 'aerial', opacity: 1 }]);
    expect(BASEMAP_LAYERS.hybrid.adds).toEqual([
      { overlay: 'hillshade', opacity: 0.2 },
      { overlay: 'contours', opacity: OPACITY_STEP_VALUES.medium },
      { overlay: 'roads', opacity: 1 },
      // State and county lines and the names of places, whole, so an admin can find the land.
      { overlay: 'labels', opacity: 1 },
    ]);
    expect(BASEMAP_LAYERS.aerial.adds).toEqual([]);
    expect(baseOf('hybrid')).toBe('aerial');
    expect(baseOf('topo')).toBe('topo');
    // Hybrid's credit names each source once; its Map data line each service's.
    expect(BASEMAP_LAYERS.hybrid.credit).toBe(BASEMAPS.aerial.credit);
    expect(BASEMAP_LAYERS.hybrid.attribution).toBe(
      [
        BASEMAPS.aerial.attribution,
        OVERLAY_TILES.hillshade.attribution,
        OVERLAY_TILES.contours.attribution,
        OVERLAY_TILES.roads.attribution,
        OVERLAY_TILES.labels.attribution,
      ].join(' '),
    );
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
    expect(OVERLAY_LAYERS.hillshade.defaultOpacity).toBe('low');
    expect(OVERLAY_LAYERS.contours.defaultOpacity).toBe('medium');
    expect(OVERLAY_LAYERS.publicLand.defaultOpacity).toBe('medium');
  });

  it('makes each raster overlay from its tile service: free, off to start, offline only when cached', () => {
    expect(RASTER_OVERLAY_IDS).toEqual([
      'publicLand',
      'hillshade',
      'water',
      'contours',
      'roads',
      'labels',
    ]);
    const entries = RASTER_OVERLAY_IDS.map((id) => {
      const layer = OVERLAY_LAYERS[id];
      expect(layer.label).toBe(OVERLAY_TILES[id].label);
      expect(layer.credit).toBe(OVERLAY_TILES[id].credit);
      expect(layer.attribution).toBe(OVERLAY_TILES[id].attribution);
      expect(layer).toMatchObject({ plan: 'free', web: true, defaultOn: false });
      return [id, layer.group, layer.offline];
    });
    expect(entries).toEqual([
      ['publicLand', 'hunting', 'live-only'],
      ['hillshade', 'terrain', 'pack'],
      ['water', 'hunting', 'pack'],
      ['contours', 'terrain', 'live-only'],
      ['roads', 'hunting', 'live-only'],
      ['labels', 'hunting', 'live-only'],
    ]);
    // Exports badge Needs signal even where everything is saved; cached ones Offline once saved.
    expect(layerBadge(OVERLAY_LAYERS.contours, true)).toBe(NEEDS_SIGNAL_BADGE);
    expect(layerBadge(OVERLAY_LAYERS.hillshade, true)).toBe(OFFLINE_BADGE);
    expect(layerBadge(OVERLAY_LAYERS.hillshade, false)).toBe(NEEDS_SIGNAL_BADGE);
    expect(layerInfoLines(OVERLAY_LAYERS.roads).find((l) => l.term === 'Offline')!.text).toBe(
      'No. It needs signal.',
    );
  });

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
    // Hybrid saves the aerial and its hillshade; its contours and roads are live only.
    expect(savedServices(BASEMAP_LAYERS.hybrid)).toEqual(['aerial', 'hillshade']);
    expect(savedServices(OVERLAY_LAYERS.water)).toEqual(['water']);
    expect(savedServices(OVERLAY_LAYERS.contours)).toEqual([]);
    expect(bytesPerSquareMile(['aerial', 'hillshade'])).toBe(
      bytesPerSquareMile(['aerial']) + bytesPerSquareMile(['hillshade']),
    );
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

  it('picks the thumbnail tile under a point, a few levels out', () => {
    const { x, y } = tileXY(-91.5, 44.6, 12);
    expect(thumbTileUrl('aerial', -91.5, 44.6, 14)).toBe(tileUrl('aerial', 12, x, y));
    expect(thumbTileUrl('topo', -91.5, 44.6, 30)).toMatch(
      new RegExp(`/tile/${USGS_MAX_TILE_ZOOM}/`),
    );
    expect(thumbTileUrl('topo', 0, 0, 0)).toMatch(/\/tile\/0\/0\/0$/);
    // An export's thumbnail stays at its first zoom or deeper.
    expect(thumbTileUrl('contours', -91.5, 44.6, 3)).toBe(
      tileUrl('contours', 12, tileXY(-91.5, 44.6, 12).x, tileXY(-91.5, 44.6, 12).y),
    );
  });

  it('allows exactly the catalog tile hosts in the web CSP', () => {
    expect(MAP_TILE_ORIGINS).toEqual([
      USGS_BASEMAP_ORIGIN,
      'https://carto.nationalmap.gov',
      'https://edits.nationalmap.gov',
    ]);
    // Every tile service a layer draws comes from one of them.
    for (const service of Object.values(TILE_SERVICES)) {
      expect(MAP_TILE_ORIGINS).toContain(new URL(service.tileUrl.replace(/[{}]/g, '')).origin);
    }
  });
});

describe('places and boundaries', () => {
  const layer = OVERLAY_LAYERS.labels;

  it('is a free, live-only USGS overlay in Hunting, drawn on top of every other overlay', () => {
    expect(layer).toMatchObject({
      kind: 'overlay',
      group: 'hunting',
      label: 'Places and boundaries',
      offline: 'live-only',
      plan: 'free',
      web: true,
      defaultOn: false,
      defaultOpacity: 'full',
      legend: null,
    });
    expect(RASTER_DRAW_ORDER.at(-1)).toBe('labels');
    // Its tiles come from a host the web's CSP already allows (img-src from MAP_TILE_ORIGINS).
    expect(MAP_TILE_ORIGINS).toContain(
      new URL(OVERLAY_TILES.labels.tileUrl.replace(/[{}]/g, '')).origin,
    );
    // Its Info never mistakes a county or town line for a property line.
    expect(layer.info.accuracy).toContain('not property lines');
  });

  it('is part of Hybrid, on the Map tab and the club maps alike', () => {
    expect(rasterDraws(chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid')).at(-1)).toEqual({
      service: 'labels',
      opacity: 1,
    });
    expect(rasterDraws(CLUB_MAP_LAYER_CHOICES).map((d) => d.service)).toContain('labels');
  });
});

describe('the club map defaults', () => {
  it('open on Hybrid, with the overlays as the catalog says', () => {
    expect(CLUB_MAP_LAYER_CHOICES).toEqual({ ...DEFAULT_LAYER_CHOICES, basemap: 'hybrid' });
  });

  it('are what Reset to default, a fresh record and the picker go back to', () => {
    const topo = switchOverlay(chooseBasemap(CLUB_MAP_LAYER_CHOICES, 'topo'), 'water', true);
    expect(isDefaultLayerChoices(topo, CLUB_MAP_LAYER_CHOICES)).toBe(false);
    const reset = resetLayerChoices(topo, CLUB_MAP_LAYER_CHOICES);
    expect(reset).toEqual({ ...CLUB_MAP_LAYER_CHOICES, recent: ['water'] });
    expect(isDefaultLayerChoices(reset, CLUB_MAP_LAYER_CHOICES)).toBe(true);
    // The Map tab's own defaults are not the club map's.
    expect(isDefaultLayerChoices(reset)).toBe(false);
    expect(parseLayerChoices(null, CLUB_MAP_LAYER_CHOICES)).toEqual(CLUB_MAP_LAYER_CHOICES);
    expect(parseLayerChoices({ basemap: 'topo' }, CLUB_MAP_LAYER_CHOICES).basemap).toBe('topo');
    const options = { surface: 'app', defaults: CLUB_MAP_LAYER_CHOICES } as const;
    expect(layerPicker(CLUB_MAP_LAYER_CHOICES, options).canReset).toBe(false);
    expect(layerPicker(topo, options).canReset).toBe(true);
    expect(layerPicker(CLUB_MAP_LAYER_CHOICES, { surface: 'app' }).canReset).toBe(true);
  });
});

describe('public land', () => {
  const layer = OVERLAY_LAYERS.publicLand;

  it('is a free, live-only USGS PAD-US overlay in Hunting, at Medium', () => {
    expect(layer).toMatchObject({
      group: 'hunting',
      label: 'Public land',
      sourceLine: 'USGS PAD-US',
      offline: 'live-only',
      plan: 'free',
      web: true,
      defaultOn: false,
      defaultOpacity: 'medium',
      credit: 'USGS PAD-US',
    });
    expect(layerBadge(layer, true)).toBe(NEEDS_SIGNAL_BADGE);
    expect(layer.info.source).toBe('USGS Gap Analysis Project, PAD-US 4');
    expect(layer.vintage).toMatch(/PAD-US 4, published 2024/);
  });

  it('says how far to trust it, and never that a hunter may hunt there', () => {
    const { accuracy } = layer.info;
    expect(accuracy).toContain('access categories are approximate');
    expect(accuracy).toContain('many local parks are unreviewed');
    expect(accuracy).toContain("check the managing agency's rules");
    expect(accuracy).toContain('does not mean you may hunt there');
    // No wording of a right to hunt anywhere it shows: only its denial.
    const words = [
      layer.label,
      layer.sourceLine,
      layer.vintage,
      ...Object.values(layer.info),
      ...layerInfoLines(layer).map((l) => l.text),
      ...layer.legend!.stops.map((s) => s.label),
    ].join(' ');
    expect(words).toContain('does not mean you may hunt');
    expect(words.replaceAll('does not mean you may hunt', '')).not.toMatch(
      /\b(open to hunting|legal to hunt|may hunt|right to hunt|allowed to hunt)\b/i,
    );
    expect(layer.legend!.note).toBe('Not a right to hunt');
  });

  it('names the six classes our renderer draws, each in its palette colour', () => {
    const { stops } = layer.legend!;
    expect(stops).toEqual(
      PUBLIC_LAND_CLASSES.map((id) => ({
        label: PUBLIC_LAND_MANAGERS[id].label,
        color: publicLand.colors[id],
      })),
    );
    expect(stops.map((s) => s.label)).toEqual([
      'Federal',
      'State or territory',
      'County, city or district',
      'Tribal',
      'Conservation group or private',
      'Joint, other or unknown',
    ]);
    expect(new Set(stops.map((s) => s.color)).size).toBe(stops.length);
    // Only public land has a legend today.
    expect(OVERLAY_IDS.filter((id) => OVERLAY_LAYERS[id].legend)).toEqual(['publicLand']);
  });

  it('credits USGS PAD-US on the map while it is on', () => {
    const on = switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true);
    expect(layerCredit(DEFAULT_LAYER_CHOICES)).not.toContain('PAD-US');
    expect(layerCredit(on)).toBe(`${BASEMAPS.aerial.credit}, USGS PAD-US`);
    expect(layerAttribution(on)).toContain('Protected Areas Database of the United States');
  });
});

describe('legends', () => {
  const on = switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true);

  it('show on the map for each layer on with one, until hidden', () => {
    expect(mapLegends(DEFAULT_LAYER_CHOICES, [])).toEqual([]);
    expect(mapLegends(on, []).map((l) => [l.id, l.legend])).toEqual([
      ['publicLand', OVERLAY_LAYERS.publicLand.legend],
    ]);
    const hidden = hideLegend([], 'publicLand');
    expect(hideLegend(hidden, 'publicLand')).toEqual(['publicLand']);
    expect(mapLegends(on, hidden)).toEqual([]);
    // Its row's Legend button puts it back.
    expect(mapLegends(on, showLegend(hidden, 'publicLand'))).toHaveLength(1);
  });

  it('forget a hidden legend once its layer is off, so it shows when turned on again', () => {
    const hidden = hideLegend([], 'publicLand');
    expect(keepHiddenLegends(hidden, on)).toEqual(['publicLand']);
    const off = switchOverlay(on, 'publicLand', false);
    expect(keepHiddenLegends(hidden, off)).toEqual([]);
  });

  it("fold to one line until opened; the row's Legend button opens it again", () => {
    expect(mapLegends(on, []).map((l) => l.open)).toEqual([false]);
    const open = toggleLegend([], 'publicLand');
    expect(mapLegends(on, [], open).map((l) => l.open)).toEqual([true]);
    expect(toggleLegend(open, 'publicLand')).toEqual([]);
    expect(openLegend(open, 'publicLand')).toEqual(['publicLand']);
    // Turned off, the layer forgets it was open: on again, it shows folded.
    expect(keepHiddenLegends(open, switchOverlay(on, 'publicLand', false))).toEqual([]);
    expect(LEGEND_WORDS.open('Public land')).toBe('Show what the Public land colours mean');
    expect(LEGEND_WORDS.fold('Public land')).toBe('Fold the Public land legend to one line');
    // What a tap does, said after the words it shows.
    const [chip] = mapLegends(on, []);
    expect(legendToggleHint(chip!)).toBe(LEGEND_WORDS.open('Public land'));
    expect(legendToggleHint({ ...chip!, open: true })).toBe(LEGEND_WORDS.fold('Public land'));
  });

  it('offer Legend in the row only while the layer is on', () => {
    const row = (c: LayerChoices) =>
      layerPicker(c, { surface: 'web' })
        .groups.flatMap((g) => g.rows)
        .find((r) => r.layer.id === 'publicLand')!;
    expect(row(DEFAULT_LAYER_CHOICES).legend).toBeNull();
    expect(row(on)).toMatchObject({ opacity: 'medium', legend: OVERLAY_LAYERS.publicLand.legend });
    expect(LEGEND_WORDS.show).toBe('Legend');
    expect(LEGEND_WORDS.hide('Public land')).toBe('Hide the Public land legend');
  });
});

describe('what the map draws', () => {
  it('draws the basemap, then the raster overlays in order, each once, the switch winning', () => {
    expect(rasterDraws(DEFAULT_LAYER_CHOICES)).toEqual([{ service: 'aerial', opacity: 1 }]);
    // Public land's solid fills lowest, so the shading, water, contours and roads read over them,
    // and the place names and boundaries over everything.
    expect(RASTER_DRAW_ORDER).toEqual([
      'publicLand',
      'hillshade',
      'water',
      'contours',
      'roads',
      'labels',
    ]);
    const hybrid = chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid');
    expect(rasterDraws(hybrid)).toEqual([
      { service: 'aerial', opacity: 1 },
      { service: 'hillshade', opacity: 0.2 },
      { service: 'contours', opacity: 0.65 },
      { service: 'roads', opacity: 1 },
      { service: 'labels', opacity: 1 },
    ]);
    // Switched on as well, the hunter's opacity wins and it is still drawn once, in its place.
    const both = switchOverlay(setOverlayOpacity(hybrid, 'hillshade', 'full'), 'hillshade', true);
    const withWater = switchOverlay(both, 'water', true);
    expect(rasterDraws(withWater)).toEqual([
      { service: 'aerial', opacity: 1 },
      { service: 'hillshade', opacity: 1 },
      { service: 'water', opacity: 1 },
      { service: 'contours', opacity: 0.65 },
      { service: 'roads', opacity: 1 },
      { service: 'labels', opacity: 1 },
    ]);
    const topo = switchOverlay(chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo'), 'hillshade', true);
    expect(rasterDraws(topo)).toEqual([
      { service: 'topo', opacity: 1 },
      { service: 'hillshade', opacity: OPACITY_STEP_VALUES.low },
    ]);
  });

  it('saves only the cached overlays drawn with a download', () => {
    expect(cachedOverlaysDrawn(DEFAULT_LAYER_CHOICES)).toEqual([]);
    expect(cachedOverlaysDrawn(chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid'))).toEqual([
      'hillshade',
    ]);
    let c = DEFAULT_LAYER_CHOICES;
    for (const id of RASTER_OVERLAY_IDS) c = switchOverlay(c, id, true);
    expect(cachedOverlaysDrawn(c)).toEqual(['hillshade', 'water']);
  });
});

describe('the overlay cap', () => {
  // Four raster overlays: every one but public land and the place names.
  const allOn = RASTER_OVERLAY_IDS.filter((id) => id !== 'publicLand' && id !== 'labels').reduce(
    (c, id) => switchOverlay(c, id, true),
    DEFAULT_LAYER_CHOICES,
  );

  it('allows four raster overlays at once; marks and presets do not count', () => {
    expect(RASTER_OVERLAY_LIMIT).toBe(4);
    // There are more raster overlays than the limit: the fifth asks which one to turn off.
    expect(RASTER_OVERLAY_IDS.length).toBeGreaterThan(RASTER_OVERLAY_LIMIT);
    expect(overlaysToMakeRoom(allOn, 'publicLand', RASTER_OVERLAY_LIMIT)).toEqual([
      'hillshade',
      'water',
      'contours',
      'roads',
    ]);
    const threeOn = switchOverlay(allOn, 'roads', false);
    expect(overlaysToMakeRoom(threeOn, 'roads', RASTER_OVERLAY_LIMIT)).toEqual([]);
    expect(overlaysToMakeRoom(allOn, 'stands', RASTER_OVERLAY_LIMIT)).toEqual([]);
    const hybrid = chooseBasemap(threeOn, 'hybrid');
    expect(overlaysToMakeRoom(hybrid, 'roads', RASTER_OVERLAY_LIMIT)).toEqual([]);
  });

  it('asks which one to turn off when one more would pass the limit', () => {
    const threeOn = switchOverlay(allOn, 'roads', false);
    expect(overlaysToMakeRoom(threeOn, 'roads', 3)).toEqual(['hillshade', 'water', 'contours']);
    // Already on, or turning a mark on: nothing to ask.
    expect(overlaysToMakeRoom(threeOn, 'water', 3)).toEqual([]);
    expect(overlaysToMakeRoom(threeOn, 'areas', 1)).toEqual([]);
    const swapped = swapOverlay(threeOn, 'water', 'roads');
    expect(RASTER_OVERLAY_IDS.filter((id) => swapped.on[id])).toEqual([
      'hillshade',
      'contours',
      'roads',
    ]);
    expect(swapped.recent[0]).toBe('roads');
    expect(OVERLAY_LIMIT_PROMPT.body('Roads and trails')).toBe(
      'Up to 4 map overlays show at once, so the map stays quick. Pick one to turn off for Roads and trails.',
    );
  });
});

describe('layer choices', () => {
  it('start on the catalog defaults', () => {
    expect(DEFAULT_LAYER_CHOICES.basemap).toBe('aerial');
    expect(OVERLAY_IDS.filter((id) => DEFAULT_LAYER_CHOICES.on[id])).toEqual([
      'stands',
      'areas',
      'hunters',
      'scent',
    ]);
    expect(DEFAULT_LAYER_CHOICES.recent).toEqual([]);
    expect(isDefaultLayerChoices(DEFAULT_LAYER_CHOICES)).toBe(true);
  });

  it('keep the last three overlays turned on as Recent, newest first', () => {
    let c = DEFAULT_LAYER_CHOICES;
    for (const id of ['stands', 'areas', 'hunters', 'scent'] as const) {
      c = switchOverlay(switchOverlay(c, id, false), id, true);
    }
    expect(c.recent).toEqual(['scent', 'hunters', 'areas']);
    expect(c.recent).toHaveLength(RECENT_LIMIT);
    // Turning one on again moves it first; turning one off leaves Recent alone.
    c = switchOverlay(c, 'areas', true);
    expect(c.recent).toEqual(['areas', 'scent', 'hunters']);
    c = switchOverlay(c, 'areas', false);
    expect(c.recent).toEqual(['areas', 'scent', 'hunters']);
    expect(c.on.areas).toBe(false);
  });

  it('set the opacity in three steps, and Reset goes back to the defaults but keeps Recent', () => {
    let c = setOverlayOpacity(DEFAULT_LAYER_CHOICES, 'areas', 'low');
    expect(overlayOpacity(c, 'areas')).toBe(OPACITY_STEP_VALUES.low);
    expect(OPACITY_STEP_VALUES).toEqual({ low: 0.35, medium: 0.65, full: 1 });
    // A layer drawn whole ignores any stored step.
    c = setOverlayOpacity(c, 'hunters', 'low');
    expect(overlayOpacity(c, 'hunters')).toBe(1);
    c = switchOverlay(chooseBasemap(c, 'topo'), 'stands', true);
    expect(isDefaultLayerChoices(c)).toBe(false);
    const reset = resetLayerChoices(c);
    expect(isDefaultLayerChoices(reset)).toBe(true);
    expect(reset.recent).toEqual(['stands']);
  });

  it('read back from storage, falling back field by field', () => {
    const c = switchOverlay(
      setOverlayOpacity(chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid'), 'areas', 'medium'),
      'scent',
      true,
    );
    expect(parseLayerChoices(JSON.parse(JSON.stringify(c)))).toEqual(c);
    for (const junk of [null, undefined, 'topo', 42, [], {}]) {
      expect(parseLayerChoices(junk)).toEqual(DEFAULT_LAYER_CHOICES);
    }
    expect(
      parseLayerChoices({
        basemap: 'satellite',
        on: { stands: false, parcels: true, areas: 'yes' },
        opacity: { areas: 'half' },
        recent: ['stands', 'parcels', 'stands', 'areas', 'hunters', 'scent'],
      }),
    ).toEqual({
      ...DEFAULT_LAYER_CHOICES,
      on: { ...DEFAULT_LAYER_CHOICES.on, stands: false },
      recent: ['stands', 'areas', 'hunters'],
    });
  });
});

describe('credits', () => {
  it('list only the layers that are on, each part once', () => {
    expect(layerCredit(DEFAULT_LAYER_CHOICES)).toBe(BASEMAPS.aerial.credit);
    expect(layerCredit(chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo'))).toBe(BASEMAPS.topo.credit);
    expect(layerCredit(chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid'))).toBe(
      'USDA, USGS The National Map',
    );
    // An overlay switched on adds its credit and Map data, each once.
    const water = switchOverlay(chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo'), 'water', true);
    expect(layerCredit(water)).toBe('USGS The National Map');
    expect(layerAttribution(water)).toBe(
      `${BASEMAPS.topo.attribution} ${OVERLAY_TILES.water.attribution}`,
    );
    expect(layerAttribution(chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo'))).toBe(
      BASEMAPS.topo.attribution,
    );
  });
});

describe('the layer picker model', () => {
  const choices: LayerChoices = switchOverlay(
    switchOverlay(DEFAULT_LAYER_CHOICES, 'hunters', true),
    'areas',
    true,
  );

  it('lists the basemaps, then the groups with layers, in order', () => {
    const picker = layerPicker(choices, { surface: 'app' });
    expect(picker.basemaps.map((b) => [b.layer.id, b.selected])).toEqual([
      ['aerial', true],
      ['topo', false],
      ['hybrid', false],
    ]);
    expect(picker.groups.map((g) => [g.label, g.rows.map((r) => r.layer.label)])).toEqual([
      ['Hunting', ['Places and boundaries', 'Public land', 'Roads and trails', 'Water']],
      ['Terrain', ['Contours', 'Hillshade']],
      ['Weather', ['Wind and your scent']],
      ['Club', ['Stands', 'Club areas', 'Hunters checked in']],
    ]);
  });

  it('shows the opacity control only for an overlay that is on and offers it', () => {
    const rows = layerPicker(choices, { surface: 'app' }).groups.flatMap((g) => g.rows);
    const opacity = Object.fromEntries(rows.map((r) => [r.layer.id, r.opacity]));
    expect(opacity).toEqual({
      labels: null,
      publicLand: null,
      roads: null,
      water: null,
      contours: null,
      hillshade: null,
      scent: null,
      stands: null,
      areas: 'full',
      hunters: null,
    });
    const on = layerPicker(switchOverlay(choices, 'hillshade', true), { surface: 'app' });
    expect(on.groups.flatMap((g) => g.rows).find((r) => r.layer.id === 'hillshade')!.opacity).toBe(
      'low',
    );
    const off = layerPicker(switchOverlay(choices, 'areas', false), { surface: 'app' });
    expect(off.groups.flatMap((g) => g.rows).find((r) => r.layer.id === 'areas')!.opacity).toBe(
      null,
    );
  });

  it('badges a basemap Offline only when every basemap it draws is saved', () => {
    const saved = (id: string) => id === 'aerial';
    const badges = layerPicker(choices, { surface: 'app', saved }).basemaps.map((b) => b.badge);
    expect(badges).toEqual([OFFLINE_BADGE, NEEDS_SIGNAL_BADGE, NEEDS_SIGNAL_BADGE]);
    expect(layerBadge(OVERLAY_LAYERS.hunters, false)).toBe(OFFLINE_BADGE);
    // A cached overlay reads Offline once its own tiles are saved; an export never does.
    const rows = layerPicker(choices, {
      surface: 'app',
      saved: (id) => id === 'hillshade' || id === 'contours',
    }).groups.flatMap((g) => g.rows);
    const badge = (id: string) => rows.find((r) => r.layer.id === id)!.badge;
    expect([badge('hillshade'), badge('water'), badge('contours')]).toEqual([
      OFFLINE_BADGE,
      NEEDS_SIGNAL_BADGE,
      NEEDS_SIGNAL_BADGE,
    ]);
  });

  it('greys the app-only layers on the web, never hiding them, and leaves them out of Recent', () => {
    const picker = layerPicker(choices, { surface: 'web' });
    const rows = picker.groups.flatMap((g) => g.rows);
    const hunters = rows.find((r) => r.layer.id === 'hunters')!;
    expect(hunters).toMatchObject({ unavailable: APP_ONLY_NOTE, on: false });
    expect(rows.find((r) => r.layer.id === 'stands')!.unavailable).toBeNull();
    expect(picker.recent.map((r) => r.layer.id)).toEqual(['areas']);
    expect(layerPicker(choices, { surface: 'app' }).recent.map((r) => r.layer.id)).toEqual([
      'areas',
      'hunters',
    ]);
  });

  it('leaves out layers the map has nothing for, and offers Reset once something changed', () => {
    const picker = layerPicker(choices, { surface: 'app', hidden: ['areas'] });
    expect(picker.groups.flatMap((g) => g.rows).map((r) => r.layer.id)).not.toContain('areas');
    expect(picker.recent.map((r) => r.layer.id)).toEqual(['hunters']);
    expect(picker.canReset).toBe(false);
    expect(layerPicker(chooseBasemap(choices, 'topo'), { surface: 'app' }).canReset).toBe(true);
  });
});
