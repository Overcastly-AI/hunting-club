// Layer choices: a basemap preset's overlays, the chosen style, choosing and parsing layers, and
// full credits.

import { BASEMAPS, STYLE_TILES } from '../../tiles/maps';
import {
  DEFAULT_LAYER_CHOICES,
  OPACITY_STEP_VALUES,
  OVERLAY_IDS,
  RECENT_LIMIT,
  chooseBasemap,
  isDefaultLayerChoices,
  layerAttribution,
  isOverlayOn,
  layerPicker,
  overlayOpacity,
  parseLayerChoices,
  mapDraws,
  resetLayerChoices,
  setOverlayOpacity,
  switchOverlay,
  chooseMapStyle,
  type LayerChoices,
  type OverlayId,
} from '../mapLayers';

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
});

describe('layer choices', () => {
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
