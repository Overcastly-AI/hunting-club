// The map layer catalog's overlays: public land, legends, what the map draws and the overlay
// cap.

import { APP_NAME } from '../../app';
import { PUBLIC_LAND_CLASSES, publicLand } from '@huntclub/design/publicLand';
import { PUBLIC_LAND_MANAGERS } from '../publicLand';
import {
  DEFAULT_LAYER_CHOICES,
  NEEDS_SIGNAL_BADGE,
  OFFLINE_BADGE,
  OPACITY_STEP_VALUES,
  OVERLAY_IDS,
  OVERLAY_LAYERS,
  savedServicesDrawn,
  chooseBasemap,
  hideLegend,
  legendToggleHint,
  openLegend,
  toggleLegend,
  keepHiddenLegends,
  LEGEND_WORDS,
  mapLegends,
  showLegend,
  layerAttribution,
  layerBadge,
  layerInfoLines,
  layerPicker,
  OVERLAY_LIMIT_PROMPT,
  overlaysToMakeRoom,
  DRAWN_OVERLAY_IDS,
  OVERLAY_LIMIT,
  mapDraws,
  servicesDrawn,
  setOverlayOpacity,
  swapOverlay,
  switchOverlay,
  PRESET_CONTOURS,
  type LayerChoices,
} from '../mapLayers';
import { creditLine, mapCredits } from '../mapCredit';

const layer = OVERLAY_LAYERS.publicLand;

describe('public land', () => {
  it('is a free USGS PAD-US overlay in Hunting, at Medium, offline with a club pack', () => {
    expect(layer).toMatchObject({
      group: 'hunting',
      label: 'Public land',
      sourceLine: 'USGS PAD-US',
      offline: 'club-pack',
      plan: 'free',
      web: true,
      defaultOn: false,
      defaultOpacity: 'medium',
    });
    expect(layerBadge(layer, true, 'app', false)).toBe(OFFLINE_BADGE);
    expect(layerBadge(layer, false, 'app', false)).toBe(NEEDS_SIGNAL_BADGE);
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
});

describe('public land', () => {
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

const on = switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true);

describe('legends', () => {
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
