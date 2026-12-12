import { APP_NAME } from '../app';
import { PUBLIC_LAND_CLASSES, publicLand } from '@huntclub/design/publicLand';

import { BASEMAPS, STYLE_TILES, TILE_SERVICES, USGS_BASEMAP_ORIGIN } from '../maps';
import { PUBLIC_LAND_MANAGERS } from '../publicLand';
import {
  APP_ONLY_NOTE,
  CLUB_MAP_LAYER_CHOICES,
  BASEMAP_LAYERS,
  DEFAULT_LAYER_CHOICES,
  MAP_LAYER_GROUPS,
  MAP_LAYERS,
  NEEDS_SIGNAL_BADGE,
  NOT_AVAILABLE_YET_NOTE,
  OFFLINE_BADGE,
  OPACITY_STEP_VALUES,
  OVERLAY_IDS,
  OVERLAY_LAYERS,
  RECENT_LIMIT,
  baseOf,
  bytesPerSquareMile,
  savedServicesDrawn,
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
  isOverlayOn,
  mapAttribution,
  layerInfoLines,
  layerPicker,
  MAP_TILE_ORIGINS,
  OVERLAY_LIMIT_PROMPT,
  overlayOpacity,
  overlaysToMakeRoom,
  parseLayerChoices,
  DRAWN_OVERLAY_IDS,
  OVERLAY_SERVICES,
  OVERLAY_LIMIT,
  mapDraws,
  resetLayerChoices,
  savedServices,
  servicesDrawn,
  setOverlayOpacity,
  swapOverlay,
  switchOverlay,
  chooseMapStyle,
  PRESET_CONTOURS,
  type LayerChoices,
  type OverlayId,
  MAP_STYLES,
} from '../mapLayers';
import { creditLine, mapCredits } from '../mapCredit';
import { BASEMAP_LAYER_IDS, mapTheme } from '../mapStyleChoice';
import { TILE_HOST, viaTileHost } from '../tileHost';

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
      ['publicLand', 'hunting', 'publicLand', 'live-only'],
      ['hillshade', 'terrain', 'dem', 'pack'],
      ['water', 'hunting', 'vectors', 'pack'],
      ['contours', 'terrain', 'contours', 'live-only'],
      ['roads', 'hunting', 'vectors', 'pack'],
      ['labels', 'hunting', 'vectors', 'pack'],
    ]);
    expect(OVERLAY_LAYERS.publicLand.label).toBe(TILE_SERVICES.publicLand.label);
    // Our own contours, read from the tile host (live on the phone; a club pack carries them).
    expect(OVERLAY_LAYERS.contours.label).toBe('Contours');
    expect(OVERLAY_LAYERS.contours.label).toBe(TILE_SERVICES.contours.label);
    expect(savedServices(OVERLAY_LAYERS.contours)).toEqual([]);
    // With no signal, our archives badge Needs signal even where everything is saved; cached
    // ones Offline once saved.
    expect(layerBadge(OVERLAY_LAYERS.publicLand, true, 'app', false)).toBe(NEEDS_SIGNAL_BADGE);
    expect(layerBadge(OVERLAY_LAYERS.hillshade, true, 'app', false)).toBe(OFFLINE_BADGE);
    expect(layerBadge(OVERLAY_LAYERS.hillshade, false, 'app', false)).toBe(NEEDS_SIGNAL_BADGE);
    expect(layerInfoLines(OVERLAY_LAYERS.publicLand).find((l) => l.term === 'Offline')!.text).toBe(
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
    });
    expect(layerBadge(layer, true, 'app', false)).toBe(NEEDS_SIGNAL_BADGE);
    expect(layer.info.source).toBe(
      `USGS Gap Analysis Project, PAD-US 4.0 (public domain), tiled by ${APP_NAME}`,
    );
    expect(layer.vintage).toBe('PAD-US 4.0, published April 2024');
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

  it('names the six classes the style draws, each in its palette colour', () => {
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
    expect(creditLine(mapCredits(DEFAULT_LAYER_CHOICES))).not.toContain('PAD-US');
    expect(creditLine(mapCredits(on))).toContain('USGS PAD-US');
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
  it('draws the base, then the drawn overlays in order, each once, the switch winning', () => {
    const aerial = chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial');
    expect(mapDraws(aerial)).toEqual([{ part: 'imagery', opacity: 1 }]);
    // Public land's solid fills lowest, so the shading, water, contours and roads read over them,
    // and the place names and boundaries over everything.
    expect(DRAWN_OVERLAY_IDS).toEqual([
      'publicLand',
      'hillshade',
      'water',
      'contours',
      'roads',
      'labels',
    ]);
    // The contours are in the presets, with the shading (PRESET_CONTOURS).
    expect(PRESET_CONTOURS).toBe(true);
    expect(mapDraws(DEFAULT_LAYER_CHOICES)).toEqual([
      { part: 'imagery', opacity: 1 },
      { part: 'hillshade', opacity: 1 },
      { part: 'water', opacity: 1 },
      { part: 'contours', opacity: 1 },
      { part: 'roads', opacity: 1 },
      { part: 'labels', opacity: 1 },
    ]);
    // A preset's overlay draws at its row's opacity, once, in its place.
    const low = setOverlayOpacity(DEFAULT_LAYER_CHOICES, 'hillshade', 'low');
    const withContours = setOverlayOpacity(low, 'contours', 'medium');
    expect(mapDraws(withContours)).toEqual([
      { part: 'imagery', opacity: 1 },
      { part: 'hillshade', opacity: OPACITY_STEP_VALUES.low },
      { part: 'water', opacity: 1 },
      { part: 'contours', opacity: OPACITY_STEP_VALUES.medium },
      { part: 'roads', opacity: 1 },
      { part: 'labels', opacity: 1 },
    ]);
    const topo = chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo');
    expect(mapDraws(topo)[0]).toEqual({ part: 'paper', opacity: 1 });
  });

  it('reads each service once, and a download saves the cached ones it reads', () => {
    expect(servicesDrawn(DEFAULT_LAYER_CHOICES)).toEqual(['aerial', 'dem', 'vectors', 'contours']);
    expect(savedServicesDrawn(chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial'))).toEqual(['aerial']);
    let c = DEFAULT_LAYER_CHOICES;
    for (const id of DRAWN_OVERLAY_IDS) c = switchOverlay(c, id, true);
    expect(servicesDrawn(c)).toEqual(['aerial', 'publicLand', 'dem', 'vectors', 'contours']);
    expect(savedServicesDrawn(c)).toEqual(['aerial', 'dem', 'vectors']);
  });
});

describe('the overlay cap', () => {
  // Four raster overlays on the plain aerial (no preset): every one but public land and the names.
  const allOn = DRAWN_OVERLAY_IDS.filter((id) => id !== 'publicLand' && id !== 'labels').reduce(
    (c, id) => switchOverlay(c, id, true),
    chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial'),
  );

  it('allows four raster overlays at once; marks and presets do not count', () => {
    expect(OVERLAY_LIMIT).toBe(4);
    // There are more raster overlays than the limit: the fifth asks which one to turn off.
    expect(DRAWN_OVERLAY_IDS.length).toBeGreaterThan(OVERLAY_LIMIT);
    expect(overlaysToMakeRoom(allOn, 'publicLand', OVERLAY_LIMIT)).toEqual([
      'hillshade',
      'water',
      'contours',
      'roads',
    ]);
    const threeOn = switchOverlay(allOn, 'roads', false);
    expect(overlaysToMakeRoom(threeOn, 'roads', OVERLAY_LIMIT)).toEqual([]);
    expect(overlaysToMakeRoom(allOn, 'stands', OVERLAY_LIMIT)).toEqual([]);
    const hybrid = chooseBasemap(threeOn, 'hybrid');
    expect(overlaysToMakeRoom(hybrid, 'roads', OVERLAY_LIMIT)).toEqual([]);
    // Hybrid's own shading, water, roads and names leave room for every other overlay.
    expect(overlaysToMakeRoom(DEFAULT_LAYER_CHOICES, 'publicLand', 1)).toEqual([]);
  });

  it('asks which one to turn off when one more would pass the limit', () => {
    const threeOn = switchOverlay(allOn, 'roads', false);
    expect(overlaysToMakeRoom(threeOn, 'roads', 3)).toEqual(['hillshade', 'water', 'contours']);
    // Already on, or turning a mark on: nothing to ask.
    expect(overlaysToMakeRoom(threeOn, 'water', 3)).toEqual([]);
    expect(overlaysToMakeRoom(threeOn, 'areas', 1)).toEqual([]);
    const swapped = swapOverlay(threeOn, 'water', 'roads');
    expect(DRAWN_OVERLAY_IDS.filter((id) => swapped.on[id])).toEqual([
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

describe("a basemap preset's overlays", () => {
  const preset = ['labels', 'roads', 'water', 'hillshade'] as const;
  const rowOn = (c: LayerChoices, id: OverlayId) =>
    layerPicker(c, { surface: 'web' })
      .groups.flatMap((g) => g.rows)
      .find((r) => r.layer.id === id)!.on;
  const drawn = (c: LayerChoices) => mapDraws(c).map((d) => d.part);

  it('read on while Hybrid and Topo draw them, and off on the plain aerial', () => {
    for (const id of preset) {
      expect(isOverlayOn(DEFAULT_LAYER_CHOICES, id)).toBe(true);
      expect(rowOn(DEFAULT_LAYER_CHOICES, id)).toBe(true);
      expect(rowOn(chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo'), id)).toBe(true);
      expect(rowOn(chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial'), id)).toBe(false);
    }
  });

  it('switch off and on again, and stay off on another basemap', () => {
    for (const id of preset) {
      const off = switchOverlay(DEFAULT_LAYER_CHOICES, id, false);
      expect(rowOn(off, id)).toBe(false);
      expect(drawn(off)).not.toContain(id);
      expect(drawn(chooseBasemap(off, 'topo'))).not.toContain(id);
      expect(isDefaultLayerChoices(off)).toBe(false);
      const back = switchOverlay(off, id, true);
      expect(rowOn(back, id)).toBe(true);
      expect(drawn(back).filter((p) => p === id)).toHaveLength(1);
      // Reset to default draws the preset whole again.
      expect(drawn(resetLayerChoices(off))).toContain(id);
    }
  });

  it('remember what was switched off; an old record without it draws the preset whole', () => {
    const off = switchOverlay(DEFAULT_LAYER_CHOICES, 'roads', false);
    expect(parseLayerChoices(JSON.parse(JSON.stringify(off))).presetOff).toEqual(['roads']);
    const { presetOff: _, ...old } = DEFAULT_LAYER_CHOICES;
    expect(parseLayerChoices(old).presetOff).toEqual([]);
    expect(parseLayerChoices({ ...old, presetOff: ['stands', 'nope', 'water'] }).presetOff).toEqual(
      ['water'],
    );
  });
});

describe('the chosen style', () => {
  it('is remembered with the choices; an old or broken record follows the app theme', () => {
    const red = chooseMapStyle(DEFAULT_LAYER_CHOICES, 'redLight');
    expect(parseLayerChoices(JSON.parse(JSON.stringify(red)))).toEqual(red);
    const { styleTheme: _, ...old } = red;
    expect(parseLayerChoices(old).styleTheme).toBeNull();
    expect(parseLayerChoices({ ...old, styleTheme: 'neon' }).styleTheme).toBeNull();
    expect(isDefaultLayerChoices(chooseMapStyle(DEFAULT_LAYER_CHOICES, 'hybrid'))).toBe(true);
    expect(isDefaultLayerChoices(chooseMapStyle(DEFAULT_LAYER_CHOICES, 'nightScout'))).toBe(false);
  });
});

describe('layer choices', () => {
  it('start on the catalog defaults', () => {
    expect(DEFAULT_LAYER_CHOICES.basemap).toBe('hybrid');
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

describe('full credits', () => {
  it('list only the layers that are on, each once', () => {
    const aerial = chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial');
    // An overlay switched on adds its Map data once.
    const water = switchOverlay(aerial, 'water', true);
    expect(layerAttribution(water)).toBe(
      `${BASEMAPS.aerial.attribution} ${STYLE_TILES.vectors.attribution}`,
    );
    expect(layerAttribution(aerial)).toBe(BASEMAPS.aerial.attribution);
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
    // Every style by name (MAP_STYLES): Night Scout and red light too, Topo's paper.
    expect(picker.basemaps.map((b) => [b.style.label, b.layer.id, b.selected])).toEqual([
      ['Hybrid', 'hybrid', true],
      ['Topo', 'topo', false],
      ['Aerial', 'aerial', false],
      ['Night Scout', 'topo', false],
      ['Red light', 'topo', false],
    ]);
    // Choosing Night Scout rings it alone, and draws Topo in the dark whatever the app's theme.
    const night = chooseMapStyle(choices, 'nightScout');
    expect(night).toMatchObject({ basemap: 'topo', styleTheme: 'dark' });
    expect(
      layerPicker(night, { surface: 'app' }).basemaps.flatMap((b) =>
        b.selected ? [b.style.id] : [],
      ),
    ).toEqual(['nightScout']);
    expect(mapTheme(night.styleTheme, 'light')).toBe('dark');
    // Choosing a basemap again follows the app's theme.
    expect(chooseBasemap(night, 'topo').styleTheme).toBeNull();
    expect(picker.groups.map((g) => [g.label, g.rows.map((r) => r.layer.label)])).toEqual([
      ['Hunting', ['Places and boundaries', 'Public land', 'Roads and trails', 'Water']],
      ['Terrain', ['Contours', 'Hillshade']],
      ['Weather', ['Wind and your scent']],
      ['Club', ['Stands', 'Club zones', 'Hunters checked in']],
    ]);
  });

  it('shows the opacity control only for an overlay that is on and offers it', () => {
    const rows = layerPicker(choices, { surface: 'app' }).groups.flatMap((g) => g.rows);
    const opacity = Object.fromEntries(rows.map((r) => [r.layer.id, r.opacity]));
    // Hybrid's preset overlays are on, so they offer it.
    expect(opacity).toEqual({
      labels: 'full',
      publicLand: null,
      roads: 'full',
      water: 'full',
      contours: 'full',
      hillshade: 'full',
      scent: null,
      stands: null,
      areas: 'full',
      hunters: null,
    });
    const on = layerPicker(switchOverlay(choices, 'publicLand', true), { surface: 'app' });
    expect(on.groups.flatMap((g) => g.rows).find((r) => r.layer.id === 'publicLand')!.opacity).toBe(
      'medium',
    );
    const off = layerPicker(switchOverlay(choices, 'areas', false), { surface: 'app' });
    expect(off.groups.flatMap((g) => g.rows).find((r) => r.layer.id === 'areas')!.opacity).toBe(
      null,
    );
  });

  it('badges a basemap Offline only when every basemap it draws is saved', () => {
    const saved = (id: string) => id === 'aerial' || id === 'vectors';
    const badges = layerPicker(choices, { surface: 'app', saved, signal: false }).basemaps.map(
      (b) => b.badge,
    );
    // Hybrid and Topo need the elevation too; the plain aerial is saved.
    expect(badges).toEqual([
      NEEDS_SIGNAL_BADGE,
      NEEDS_SIGNAL_BADGE,
      OFFLINE_BADGE,
      NEEDS_SIGNAL_BADGE,
      NEEDS_SIGNAL_BADGE,
    ]);
    expect(layerBadge(OVERLAY_LAYERS.hunters, false)).toBe(OFFLINE_BADGE);
    // A cached overlay reads Offline once its own tiles are saved; an export never does.
    const rows = layerPicker(choices, {
      surface: 'app',
      saved: (id) => id === 'dem' || id === 'publicLand',
      signal: false,
    }).groups.flatMap((g) => g.rows);
    const badge = (id: string) => rows.find((r) => r.layer.id === id)!.badge;
    expect([badge('hillshade'), badge('water'), badge('publicLand')]).toEqual([
      OFFLINE_BADGE,
      NEEDS_SIGNAL_BADGE,
      NEEDS_SIGNAL_BADGE,
    ]);
  });

  it('shows no Offline or Needs signal badge on the web, the app keeps them', () => {
    const web = layerPicker(choices, { surface: 'web' });
    expect(web.basemaps.every((b) => b.badge === null)).toBe(true);
    expect(web.groups.flatMap((g) => g.rows).every((r) => r.badge === null)).toBe(true);
    expect(
      layerPicker(choices, { surface: 'web', signal: false }).basemaps.every((b) => !b.badge),
    ).toBe(true);
    expect(layerBadge(OVERLAY_LAYERS.publicLand, false, 'web', false)).toBeNull();
    expect(layerBadge(OVERLAY_LAYERS.publicLand, false, 'app', false)).toBe(NEEDS_SIGNAL_BADGE);
  });

  // Overcastly Design audit (P0): Needs signal showed on 4 of 5 basemaps in the normal, online
  // state (only the one the club's pack saved said Offline). It applies only with no signal.
  describe('Needs signal on each basemap, by what is saved and whether the phone has signal', () => {
    const ALL = ['hybrid', 'topo', 'aerial', 'nightScout', 'redLight'];
    const badges = (signal: boolean | null, saved: (id: string) => boolean) =>
      Object.fromEntries(
        layerPicker(choices, { surface: 'app', saved, signal }).basemaps.map((b) => [
          b.style.id,
          b.badge?.label ?? null,
        ]),
      );
    const nothing = () => false;
    const aerialOnly = (id: string) => id === 'aerial';
    const everything = () => true;

    it('lists the five basemaps', () => {
      expect(MAP_STYLES.map((style) => style.id)).toEqual(ALL);
    });

    it.each([true, null])(
      'with signal %s: none says Needs signal, saved ones say Offline',
      (signal) => {
        expect(badges(signal, nothing)).toEqual(Object.fromEntries(ALL.map((l) => [l, null])));
        expect(badges(signal, aerialOnly)).toEqual({
          hybrid: null,
          topo: null,
          aerial: 'Offline',
          nightScout: null,
          redLight: null,
        });
        expect(badges(signal, everything)).toEqual(
          Object.fromEntries(ALL.map((l) => [l, 'Offline'])),
        );
      },
    );

    it('with no signal: each one not saved says Needs signal, each saved one Offline', () => {
      expect(badges(false, nothing)).toEqual(
        Object.fromEntries(ALL.map((l) => [l, 'Needs signal'])),
      );
      expect(badges(false, aerialOnly)).toEqual({
        hybrid: 'Needs signal',
        topo: 'Needs signal',
        aerial: 'Offline',
        nightScout: 'Needs signal',
        redLight: 'Needs signal',
      });
      expect(badges(false, everything)).toEqual(Object.fromEntries(ALL.map((l) => [l, 'Offline'])));
    });

    it('treats the overlays the same way: Needs signal only with no signal', () => {
      const rows = (signal: boolean | null) =>
        layerPicker(choices, { surface: 'app', signal }).groups.flatMap((g) => g.rows);
      const needs = (signal: boolean | null) =>
        rows(signal)
          .filter((r) => r.badge === NEEDS_SIGNAL_BADGE)
          .map((r) => r.layer.id);
      expect(needs(true)).toEqual([]);
      expect(needs(null)).toEqual([]);
      expect(needs(false)).toContain('publicLand');
      // What the phone draws itself says Offline whatever the signal.
      for (const signal of [true, false, null])
        expect(rows(signal).find((r) => r.layer.id === 'hunters')!.badge).toBe(OFFLINE_BADGE);
    });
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

  it('says a hosted archive not up yet is not available, app and web, and never draws it', () => {
    const on = switchOverlay(choices, 'contours', true);
    for (const surface of ['app', 'web'] as const) {
      const rows = layerPicker(on, { surface, missing: ['contours'] }).groups.flatMap(
        (g) => g.rows,
      );
      expect(rows.find((r) => r.layer.id === 'contours')).toMatchObject({
        unavailable: NOT_AVAILABLE_YET_NOTE,
        on: false,
      });
      expect(rows.find((r) => r.layer.id === 'publicLand')!.unavailable).toBeNull();
    }
  });

  it('leaves out layers the map has nothing for, and offers Reset once something changed', () => {
    const picker = layerPicker(choices, { surface: 'app', hidden: ['areas'] });
    expect(picker.groups.flatMap((g) => g.rows).map((r) => r.layer.id)).not.toContain('areas');
    expect(picker.recent.map((r) => r.layer.id)).toEqual(['hunters']);
    expect(picker.canReset).toBe(false);
    expect(layerPicker(chooseBasemap(choices, 'topo'), { surface: 'app' }).canReset).toBe(true);
  });
});

describe('the Map data line', () => {
  it("holds every credit: the layers' and the pack's, the pack's once", () => {
    const topo = chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo');
    expect(mapAttribution(topo)).toBe(layerAttribution(topo));
    expect(mapAttribution(topo, BASEMAPS.topo)).toBe(
      `${layerAttribution(topo)} ${BASEMAPS.topo.attribution}`,
    );
    expect(mapAttribution(DEFAULT_LAYER_CHOICES, BASEMAPS.aerial)).toBe(
      layerAttribution(DEFAULT_LAYER_CHOICES),
    );
  });
});
