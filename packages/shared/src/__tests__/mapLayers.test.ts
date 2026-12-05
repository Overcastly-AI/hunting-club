import { BASEMAPS, thumbTileUrl, tileUrl, tileXY, USGS_MAX_TILE_ZOOM } from '../maps';
import {
  APP_ONLY_NOTE,
  BASEMAP_LAYER_IDS,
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
  basemapBytesPerSquareMile,
  chooseBasemap,
  isDefaultLayerChoices,
  layerAttribution,
  layerBadge,
  layerCredit,
  layerInfoLines,
  layerPicker,
  overlayOpacity,
  parseLayerChoices,
  resetLayerChoices,
  setOverlayOpacity,
  switchOverlay,
  type LayerChoices,
} from '../mapLayers';

describe('the map layer catalog', () => {
  it('holds every layer once, in the picker group order', () => {
    const ids = MAP_LAYERS.map((layer) => layer.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([...BASEMAP_LAYER_IDS, 'scent', 'stands', 'areas', 'hunters']);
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

  it('names the basemaps from BASEMAPS, and makes Hybrid a preset of the two', () => {
    expect(BASEMAP_LAYERS.aerial.label).toBe(BASEMAPS.aerial.label);
    expect(BASEMAP_LAYERS.topo.label).toBe(BASEMAPS.topo.label);
    expect(BASEMAP_LAYERS.hybrid.draws.map((d) => d.basemap)).toEqual(['aerial', 'topo']);
    expect(BASEMAP_LAYERS.hybrid.draws[1]!.opacity).toBeLessThan(1);
    expect(baseOf('hybrid')).toBe('aerial');
    expect(baseOf('topo')).toBe('topo');
    // Hybrid's credit names each source once.
    expect(BASEMAP_LAYERS.hybrid.credit).toBe(BASEMAPS.aerial.credit);
    expect(BASEMAP_LAYERS.hybrid.attribution).toBe(
      `${BASEMAPS.aerial.attribution} ${BASEMAPS.topo.attribution}`,
    );
  });

  it('never fades people or stands: only club areas offer opacity', () => {
    const withOpacity = OVERLAY_IDS.filter((id) => OVERLAY_LAYERS[id].defaultOpacity !== null);
    expect(withOpacity).toEqual(['areas']);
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
    // Hybrid saves both basemaps.
    expect(basemapBytesPerSquareMile(BASEMAP_LAYERS.hybrid)).toBe(
      basemapBytesPerSquareMile(BASEMAP_LAYERS.aerial) +
        basemapBytesPerSquareMile(BASEMAP_LAYERS.topo),
    );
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
  });
});

describe('layer choices', () => {
  it('start on the catalog defaults', () => {
    expect(DEFAULT_LAYER_CHOICES.basemap).toBe('aerial');
    expect(OVERLAY_IDS.every((id) => DEFAULT_LAYER_CHOICES.on[id])).toBe(true);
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
      ['Weather', ['Wind and your scent']],
      ['Club', ['Stands', 'Club areas', 'Hunters checked in']],
    ]);
  });

  it('shows the opacity control only for an overlay that is on and offers it', () => {
    const rows = layerPicker(choices, { surface: 'app' }).groups.flatMap((g) => g.rows);
    const opacity = Object.fromEntries(rows.map((r) => [r.layer.id, r.opacity]));
    expect(opacity).toEqual({ scent: null, stands: null, areas: 'full', hunters: null });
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
