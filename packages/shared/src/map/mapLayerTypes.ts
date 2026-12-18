// The map layer catalog's shapes (mapLayers.ts): groups, opacity steps, the layer types, the
// tile service under each base and overlay, and the sources the catalog credits.

import type { StandTypeIconName } from '../enums';
import type { TileServiceId } from '../tiles/maps';
import type { BasemapBase, BasemapLayerId } from './mapStyleChoice';

import type { MapPart } from './layerChoices';

/** The picker's groups, in the order they show. A group with no layers does not show. */
export const MAP_LAYER_GROUPS = ['basemap', 'hunting', 'terrain', 'weather', 'club'] as const;

export type MapLayerGroup = (typeof MAP_LAYER_GROUPS)[number];

export const MAP_LAYER_GROUP_LABELS: Record<MapLayerGroup, string> = {
  basemap: 'Basemap',
  hunting: 'Hunting',
  terrain: 'Terrain',
  weather: 'Weather',
  club: 'Club',
};

/**
 * An overlay's opacity: three steps, not a slider (owner decision D6, no new dependency).
 * The value is what the map multiplies the layer's own paint by.
 */
export const OPACITY_STEPS = ['low', 'medium', 'full'] as const;

export type OpacityStep = (typeof OPACITY_STEPS)[number];

export const OPACITY_STEP_VALUES: Record<OpacityStep, number> = {
  low: 0.35,
  medium: 0.65,
  full: 1,
};

export const OPACITY_STEP_LABELS: Record<OpacityStep, string> = {
  low: 'Low',
  medium: 'Medium',
  full: 'Full',
};

/**
 * How a layer works with no signal: `pack` once saved on the phone (a downloaded area or the
 * club's map pack), `club-pack` only within a club map pack saved on the phone (its extract of one
 * of our hosted archives: a phone's own download cannot save it), `on-device` always (it comes
 * over the mesh or is kept on the phone).
 */
export type LayerOffline = 'pack' | 'club-pack' | 'on-device';

/** Who gets it. Everything over the mesh is free forever. */
export type LayerPlan = 'free' | 'club';

/** One entry of a layer's legend: the colour the map draws and what it means, in words. */
export type LegendStop = {
  /** Mixed case, plain words: the words alone say it (colour is never the only cue). */
  label: string;
  /** `#rrggbb`: the colour the tiles are drawn in (a design token, never typed here). */
  color: string;
};

/**
 * A layer's legend: the chip on the map while the layer is on (bottom left, over the footer
 * line), and its Legend button in the Layers row. The same words in the app and on the web.
 */
export type LayerLegend = {
  stops: readonly LegendStop[];
  /** A line the chip always shows under the layer's name (null: none). */
  note: string | null;
};

/** The Info sheet's words for a layer. */
export type LayerInfo = {
  /** What it shows. */
  shows: string;
  /** Why a hunter cares. */
  why: string;
  /** Who makes it. */
  source: string;
  /** How far to trust it. */
  accuracy: string;
};

export type LayerCommon = {
  group: MapLayerGroup;
  /** The row's name: mixed case, plain words. */
  label: string;
  /** The row's second line (13 px, muted). */
  sourceLine: string;
  info: LayerInfo;
  /** How old the data is. */
  vintage: string;
  offline: LayerOffline;
  plan: LayerPlan;
  /** The full credit in the picker's Map data line (null: none needed). */
  attribution: string | null;
  /** The web admin draws it too; otherwise its row there is greyed, never hidden. */
  web: boolean;
};

/** The tile service under each base. */
export const BASE_SERVICES: Record<BasemapBase, TileServiceId> = {
  imagery: 'aerial',
  paper: 'vectors',
};

/**
 * The overlays the map draws (MapLibre layers from STYLE_TILES), in the order
 * they draw, bottom first: public land's solid fills lowest, so the shading, water, contours and
 * roads read over them, and the place names and boundaries on top of everything.
 */
export const DRAWN_OVERLAY_IDS = [
  'publicLand',
  'hillshade',
  'water',
  'contours',
  'roads',
  'labels',
] as const;

export type DrawnOverlayId = (typeof DRAWN_OVERLAY_IDS)[number];

/** The tile service each drawn overlay reads. */
export const OVERLAY_SERVICES: Record<DrawnOverlayId, TileServiceId> = {
  publicLand: 'publicLand',
  hillshade: 'dem',
  water: 'vectors',
  contours: 'contours',
  roads: 'vectors',
  labels: 'vectors',
};

export type BasemapLayer = LayerCommon & {
  kind: 'basemap';
  id: BasemapLayerId;
  /** What it is drawn on. */
  base: BasemapBase;
  /**
   * The overlays its preset draws over it (Hybrid's and Topo's shading, water, roads and names):
   * their rows read on and switch them off (`isOverlayOn`), and they draw at the row's opacity.
   */
  adds: readonly DrawnOverlayId[];
};

/**
 * Every overlay, in the order its rows show within a group: the marks and the wind, then the
 * drawn overlays (Hunting: places and boundaries, public land, roads and trails, water; Terrain:
 * contours, hillshade).
 */
export const OVERLAY_IDS = [
  'stands',
  'areas',
  'hunters',
  'scent',
  'labels',
  'publicLand',
  'roads',
  'water',
  'contours',
  'hillshade',
] as const satisfies readonly string[];

export type OverlayId = (typeof OVERLAY_IDS)[number];

/** Whether an overlay is one the map draws (with an opacity, counted by OVERLAY_LIMIT). */
export const isDrawnOverlay = (id: string): id is DrawnOverlayId =>
  (DRAWN_OVERLAY_IDS as readonly string[]).includes(id);

/**
 * An overlay row's icon, by Lucide name (the stands' is the shared ladder-stand glyph); the app
 * and the web each map the names to their own Lucide components, as they do stand icons.
 */
export type OverlayIconName =
  | StandTypeIconName
  | 'Pentagon'
  | 'Users'
  | 'Wind'
  | 'Trees'
  | 'Route'
  | 'Droplets'
  | 'Spline'
  | 'Mountain'
  | 'MapPin';

export type OverlayLayer = LayerCommon & {
  kind: 'overlay';
  id: OverlayId;
  icon: OverlayIconName;
  defaultOn: boolean;
  /**
   * Its opacity to start with, and the row offers the three steps; null for marks that are always
   * drawn whole (people and stands must never fade into the imagery).
   */
  defaultOpacity: OpacityStep | null;
  /** What its colours mean (null: it needs none). */
  legend: LayerLegend | null;
};

export type MapLayer = BasemapLayer | OverlayLayer;

/**
 * Whether Hybrid's and Topo's presets (and so Night Scout's) draw the pre-built contours, with
 * the shading (owner decision, 2026-12-06): on.
 */
export const PRESET_CONTOURS: boolean = true;

/**
 * The vector presets (the UI Director's MapLibre brief, 2026-12-05): over the aerial (Hunt
 * Hybrid) and on the paper (Hunt Topo, Night Scout), a subtle shading from the elevation tiles,
 * the water, the roads and trails, and the places and boundaries with their names, whole: imagery
 * a hunter can find their land on (UAT 2026-12-05). The shading is on at its palette's full
 * strength (the reference sheet's), the same as the Hillshade overlay switched on at Full, so
 * switching it on never draws it fainter. The contours are in too (PRESET_CONTOURS).
 */
export const VECTOR_PRESET: readonly DrawnOverlayId[] = [
  'hillshade',
  'water',
  ...(PRESET_CONTOURS ? (['contours'] as const) : []),
  'roads',
  'labels',
];

export const USGS_SOURCE = 'USGS The National Map';

export const USGS_INFO_SOURCE = 'U.S. Geological Survey, The National Map (public domain)';

export const OPENSTREETMAP_INFO_SOURCE =
  'OpenStreetMap contributors, drawn by OpenFreeMap in the OpenMapTiles schema (ODbL)';

export const ELEVATION_INFO_SOURCE =
  'USGS 3D Elevation Program, from the AWS Terrain Tiles (Tilezen), drawn on the phone or in the browser';

export const CLUB_SOURCE = 'Your club';

/** A basemap layer's parts, bottom first: its base, then its preset's overlays. */
export const basemapParts = (layer: Pick<BasemapLayer, 'base' | 'adds'>): MapPart[] => [
  layer.base,
  ...layer.adds,
];

/** The tile service a part of the map reads. */
export const partService = (part: MapPart): TileServiceId =>
  isDrawnOverlay(part) ? OVERLAY_SERVICES[part] : BASE_SERVICES[part];

/** The tile services a basemap layer reads, bottom first, each once. */
export const basemapServices = (layer: Pick<BasemapLayer, 'base' | 'adds'>): TileServiceId[] => [
  ...new Set(basemapParts(layer).map(partService)),
];
