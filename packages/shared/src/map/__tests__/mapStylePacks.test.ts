// A club pack's extracts of the contours and public land in the style: read from the phone within
// the pack's bounds, the live archives still drawn everywhere else.
import { DEFAULT_LAYER_CHOICES, switchOverlay } from '../mapLayers';
import { STYLE_TILES } from '../../tiles/maps';
import { PUBLIC_LAND } from '../publicLand';
import {
  buildMapStyle,
  catalogLayerId,
  CONTOUR_LAYERS,
  PACK_EXTRACT_SOURCE,
  packExtractSource,
  PUBLIC_LAND_LAYERS,
  TILT_HIDDEN_LAYERS,
} from '../mapStyle';
import { hybrid, ids } from '../../testing/mapStyleFixtures';

const PACK = {
  bounds: [-86, 33, -85, 34] as [number, number, number, number],
  minZoom: 10,
  maxZoom: 16,
};
const withLand = switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true);
const extracts = [
  {
    service: 'contours' as const,
    source: packExtractSource(PACK, 'contours', 'file:///p.contours.pmtiles'),
  },
  {
    service: 'publicLand' as const,
    source: packExtractSource(PACK, 'publicLand', 'file:///p.public-land.pmtiles'),
  },
];
const first = `${PACK_EXTRACT_SOURCE}-1`;
const second = `${PACK_EXTRACT_SOURCE}-2`;

describe('club pack extracts in the style', () => {
  it("read the saved file within the pack's bounds, at the zooms the builder cut", () => {
    const { contours } = STYLE_TILES;
    expect(extracts[0]!.source).toEqual({
      type: 'vector',
      url: 'pmtiles://file:///p.contours.pmtiles',
      minzoom: Math.max(contours.minTileZoom, PACK.minZoom),
      maxzoom: Math.min(contours.maxTileZoom, PACK.maxZoom),
      attribution: expect.any(String),
      bounds: PACK.bounds,
    });
  });

  it('draw each overlay again from its extract, over the live archive', () => {
    const style = buildMapStyle(withLand, { theme: 'dark', packExtracts: extracts });
    // The live archives stay (beyond the pack), each extract its own source.
    expect(style.sources[STYLE_TILES.contours.source]).toBeDefined();
    expect(style.sources[first]).toBe(extracts[0]!.source);
    expect(style.sources[second]).toBe(extracts[1]!.source);
    const layerIds = ids(style);
    for (const id of Object.values(CONTOUR_LAYERS)) {
      const copy = `${id}@${first}`;
      expect(layerIds.indexOf(copy)).toBeGreaterThan(layerIds.indexOf(id));
      expect(style.layers.find((l) => l.id === copy)!.source).toBe(first);
      expect(catalogLayerId(copy)).toBe(id);
    }
    // Public land's edges from the extract; its wash from the live archive alone.
    const edge = style.layers.find((l) => l.id === `${PUBLIC_LAND_LAYERS.edge}@${second}`)!;
    expect(edge.source).toBe(second);
    expect(new Set(layerIds).size).toBe(style.layers.length);
  });
});

describe('club pack extracts in the style, one wash only', () => {
  it("never draw public land's see-through fill twice inside a pack", () => {
    const style = buildMapStyle(withLand, { theme: 'dark', packExtracts: extracts });
    const landFills = style.layers.filter(
      (l) => l.type === 'fill' && l['source-layer'] === PUBLIC_LAND.sourceLayer,
    );
    // One wash, from the live archive: no darker box over the pack, no rectangle edge.
    expect(landFills.map((l) => [l.id, l.source])).toEqual([
      [PUBLIC_LAND_LAYERS.fill, STYLE_TILES.publicLand.source],
    ]);
    expect(style.layers.filter((l) => l.source === second).map((l) => l.type)).toEqual(['line']);
  });
});

describe('club pack extracts in the style, overlays off or tilted', () => {
  it('add nothing for an overlay that is switched off', () => {
    const style = buildMapStyle(DEFAULT_LAYER_CHOICES, { theme: 'dark', packExtracts: extracts });
    // Public land is off by default: its extract is neither a source nor drawn.
    expect(style.sources[second]).toBeUndefined();
    expect(ids(style).filter((id) => id.endsWith(second))).toEqual([]);
    const contoursOff = switchOverlay(DEFAULT_LAYER_CHOICES, 'contours', false);
    expect(buildMapStyle(contoursOff, { theme: 'dark', packExtracts: extracts }).sources).toEqual(
      buildMapStyle(contoursOff, { theme: 'dark' }).sources,
    );
    expect(buildMapStyle(DEFAULT_LAYER_CHOICES, { theme: 'dark', packExtracts: [] })).toEqual(
      hybrid,
    );
  });

  it("leave a copy's minor contours out while tilted, as the live ones", () => {
    const tilted = buildMapStyle(DEFAULT_LAYER_CHOICES, {
      theme: 'dark',
      tilted: true,
      packExtracts: extracts,
    });
    for (const id of TILT_HIDDEN_LAYERS) expect(ids(tilted)).not.toContain(`${id}@${first}`);
    expect(ids(tilted)).toContain(`${CONTOUR_LAYERS.index}@${first}`);
  });
});
