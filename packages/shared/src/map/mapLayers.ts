// The map layer catalog (docs/research/map-layers-2026-12-05.md "Layer picker spec"): every
// layer the app's Layers sheet and the web's Layers panel offer, in one list, and the one picker
// model both render from. No layer exists outside MAP_LAYERS. The tiles come from TILE_SERVICES
// (maps.ts: the USGS BASEMAPS, which the club map-pack builder also reads, and the elevation,
// vector, contour and public land STYLE_TILES); the MapLibre style of a set of choices is built from
// this catalog by mapStyle.ts, one style for the app and the web.

import { TILE_SERVICES } from '../tiles/maps';
import { OPENFREEMAP_GLYPHS, TILE_HOST, viaTileHost } from '../tiles/tileHost';

import {
  type LayerLegend,
  OVERLAY_IDS,
  OVERLAY_SERVICES,
  type OverlayId,
  type OverlayLayer,
  basemapServices,
  isDrawnOverlay,
} from './mapLayerTypes';
import { type LayerChoices, isOverlayOn } from './layerChoices';
import { MAP_LAYERS, OVERLAY_LAYERS } from './mapLayerCatalog';

export {
  BASE_SERVICES,
  type BasemapLayer,
  basemapParts,
  basemapServices,
  DRAWN_OVERLAY_IDS,
  type DrawnOverlayId,
  isDrawnOverlay,
  type LayerInfo,
  type LayerLegend,
  type LayerOffline,
  type LayerPlan,
  type LegendStop,
  MAP_LAYER_GROUP_LABELS,
  MAP_LAYER_GROUPS,
  type MapLayer,
  type MapLayerGroup,
  OPACITY_STEP_LABELS,
  OPACITY_STEP_VALUES,
  OPACITY_STEPS,
  type OpacityStep,
  OVERLAY_IDS,
  OVERLAY_SERVICES,
  type OverlayIconName,
  type OverlayId,
  type OverlayLayer,
  partService,
  PRESET_CONTOURS,
} from './mapLayerTypes';
export * from './basemapLayers';
export * from './mapLayerCatalog';
export * from './layerChoices';
export * from './layerPicker';

/** An overlay with a legend. */
export type LegendLayer = OverlayLayer & { legend: LayerLegend };

/**
 * A legend chip on the map: folded to one line (its swatches, the layer's name and its note)
 * until the hunter opens it to every stop, so the chip stays inside the map's chrome budget.
 */
export type LegendChip = LegendLayer & { open: boolean };

/** The legend's words in the app and on the web: the row's button and the chip's controls. */
export const LEGEND_WORDS = {
  /** The ghost button in an overlay's row while it is on. */
  show: 'Legend',
  /** That button's spoken hint: it puts the chip back on the map, open. */
  showHint: (label: string) => `Shows the ${label} legend on the map`,
  /** The chip's dismiss button's spoken name. */
  hide: (label: string) => `Hide the ${label} legend`,
  /** The folded chip's spoken name: what a tap does. */
  open: (label: string) => `Show what the ${label} colours mean`,
  /** The open chip's header's spoken name. */
  fold: (label: string) => `Fold the ${label} legend to one line`,
} as const;

/**
 * What a tap on a legend chip's line (folded) or header (open) does, said after its words (the
 * button's name is the words it shows, the layer's name and its note).
 */
export const legendToggleHint = (chip: LegendChip): string =>
  chip.open ? LEGEND_WORDS.fold(chip.label) : LEGEND_WORDS.open(chip.label);

const withId = (ids: readonly OverlayId[], id: OverlayId): OverlayId[] => [
  ...new Set([...ids, id]),
];

const withoutId = (ids: readonly OverlayId[], id: OverlayId): OverlayId[] =>
  ids.filter((i) => i !== id);

/**
 * The legend chips the map shows now, in row order: each overlay that is on and has a legend,
 * unless the hunter hid it (the chip's X), folded unless it is in `open`. Its row's Legend button
 * shows it again, open.
 */
export const mapLegends = (
  choices: LayerChoices,
  hidden: readonly OverlayId[],
  open: readonly OverlayId[] = [],
): LegendChip[] =>
  OVERLAY_IDS.flatMap((id) => {
    const layer = OVERLAY_LAYERS[id];
    return isOverlayOn(choices, id) && layer.legend && !hidden.includes(id)
      ? [{ ...layer, legend: layer.legend, open: open.includes(id) }]
      : [];
  });

/** Hides an overlay's legend chip (its X). */
export const hideLegend = withId;

/** Shows an overlay's legend chip again (its row's Legend button). */
export const showLegend = withoutId;

/** Opens a folded legend chip, or folds an open one (a tap on its line or its header). */
export const toggleLegend = (open: readonly OverlayId[], id: OverlayId): OverlayId[] =>
  open.includes(id) ? withoutId(open, id) : withId(open, id);

/** Opens an overlay's legend chip (its row's Legend button: the hunter asked for the key). */
export const openLegend = withId;

/**
 * The hidden or open legends to keep once the choices change: a layer turned off forgets both,
 * so turned on again its legend shows, folded.
 */
export const keepHiddenLegends = (
  hidden: readonly OverlayId[],
  choices: LayerChoices,
): OverlayId[] => hidden.filter((id) => isOverlayOn(choices, id));

/** A URL template's origin. */
const originOf = (url: string) => new URL(url.replace(/[{}]/g, '')).origin;

/**
 * Every origin the web's map reads its tiles and glyphs from, through the tile host
 * (`viaTileHost`): the web admin's Content-Security-Policy allows exactly these
 * (infra/src/security-headers.ts), the tile host alone while it mirrors every service. A new
 * layer whose host the tile host does not mirror adds its own origin here, never by hand.
 */
export const MAP_TILE_ORIGINS: readonly string[] = [
  ...new Set(
    [
      ...MAP_LAYERS.flatMap((layer) =>
        layer.kind === 'basemap'
          ? basemapServices(layer)
          : isDrawnOverlay(layer.id)
            ? [OVERLAY_SERVICES[layer.id]]
            : [],
      ).map((id) => TILE_SERVICES[id].tileUrl),
      OPENFREEMAP_GLYPHS,
    ].map((url) => originOf(viaTileHost(url, TILE_HOST))),
  ),
];
