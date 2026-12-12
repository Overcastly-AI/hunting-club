// The map layer catalog (docs/research/map-layers-2026-12-05.md "Layer picker spec"): every
// layer the app's Layers sheet and the web's Layers panel offer, in one list, and the one picker
// model both render from. No layer exists outside MAP_LAYERS. The tiles come from TILE_SERVICES
// (maps.ts: the USGS BASEMAPS, which the club map-pack builder also reads, and the elevation,
// vector, contour and public land STYLE_TILES); the MapLibre style of a set of choices is built from
// this catalog by mapStyle.ts, one style for the app and the web.

import { APP_NAME } from './app';
import {
  basemapPalettes,
  THEME_NAMES,
  type BasemapStyleId,
  type ThemeName,
} from '@huntclub/design/basemaps';
import { PUBLIC_LAND_CLASSES, publicLand } from '@huntclub/design/publicLand';

import type { StandTypeIconName } from './enums';
import {
  BASEMAPS,
  DOWNLOAD_LIMITS,
  estimatePack,
  formatBytes,
  TILE_SERVICES,
  type BasemapId,
  type TileService,
  type TileServiceId,
} from './maps';
import { PADUS_RELEASE, PUBLIC_LAND_MANAGERS } from './publicLand';
import { OPENFREEMAP_GLYPHS, TILE_HOST, viaTileHost } from './tileHost';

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
 * club's map pack), `live-only` never, `on-device` always (it comes over the mesh or is kept on
 * the phone).
 */
export type LayerOffline = 'pack' | 'live-only' | 'on-device';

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

type LayerCommon = {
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

/**
 * What a basemap is drawn on: the USGS aerial, or the paper of the vector styles (Hunt Topo, and
 * Night Scout in the dark).
 */
export const BASEMAP_BASES = ['imagery', 'paper'] as const;
export type BasemapBase = (typeof BASEMAP_BASES)[number];

/** The tile service under each base. */
export const BASE_SERVICES: Record<BasemapBase, TileServiceId> = {
  imagery: 'aerial',
  paper: 'vectors',
};

/**
 * The USGS basemap a base stands for where only a USGS raster will do: the club's map pack drawn
 * under it (the map-pack builder makes USGS packs) and its fallback picture.
 */
const BASE_PACKS: Record<BasemapBase, BasemapId> = { imagery: 'aerial', paper: 'topo' };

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

export const BASEMAP_LAYER_IDS = ['hybrid', 'topo', 'aerial'] as const;
export type BasemapLayerId = (typeof BASEMAP_LAYER_IDS)[number];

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
const VECTOR_PRESET: readonly DrawnOverlayId[] = [
  'hillshade',
  'water',
  ...(PRESET_CONTOURS ? (['contours'] as const) : []),
  'roads',
  'labels',
];

const USGS_SOURCE = 'USGS The National Map';
const USGS_INFO_SOURCE = 'U.S. Geological Survey, The National Map (public domain)';
const OPENSTREETMAP_INFO_SOURCE =
  'OpenStreetMap contributors, drawn by OpenFreeMap in the OpenMapTiles schema (ODbL)';
const ELEVATION_INFO_SOURCE =
  'USGS 3D Elevation Program, from the AWS Terrain Tiles (Tilezen), drawn on the phone or in the browser';
const CLUB_SOURCE = 'Your club';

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

const servicesAttribution = (services: readonly TileServiceId[]) =>
  [...new Set(services.map((id) => TILE_SERVICES[id].attribution))].join(' ');

function basemapLayer(
  id: BasemapLayerId,
  label: string,
  base: BasemapBase,
  adds: BasemapLayer['adds'],
  rest: Pick<LayerCommon, 'info' | 'vintage' | 'sourceLine'>,
): BasemapLayer {
  const services = basemapServices({ base, adds });
  return {
    kind: 'basemap',
    id,
    group: 'basemap',
    label,
    offline: 'pack',
    plan: 'free',
    attribution: servicesAttribution(services),
    web: true,
    base,
    adds,
    ...rest,
  };
}

/** The basemaps, one picked at a time. */
export const BASEMAP_LAYERS: Record<BasemapLayerId, BasemapLayer> = {
  hybrid: basemapLayer('hybrid', 'Hybrid', 'imagery', VECTOR_PRESET, {
    sourceLine: 'USGS aerial, OpenStreetMap',
    info: {
      shows:
        'Hunt Hybrid: the aerial photos with a subtle hillshade, creeks and ponds, roads and trails, park and forest edges, state and county lines, and the names of places, peaks and roads.',
      why: 'Find your land on the photos, then see cover and terrain together: where the timber meets the ridge, and how to get there.',
      source: `${USGS_INFO_SOURCE}; ${ELEVATION_INFO_SOURCE}; ${OPENSTREETMAP_INFO_SOURCE}`,
      accuracy:
        'The photos are about 1 m per pixel and soften past the closest zoom. Roads, trails and water are as OpenStreetMap volunteers mapped them: a road shown may be gated or closed, and is no right to cross private land. A park or forest edge is a hint, not public land.',
    },
    vintage:
      'USDA NAIP photos, refreshed by state every 2 to 3 years; OpenStreetMap, rebuilt every week',
  }),
  topo: basemapLayer('topo', 'Topo', 'paper', VECTOR_PRESET, {
    sourceLine: 'OpenStreetMap, USGS elevation',
    info: {
      shows:
        'Hunt Topo in daylight, Night Scout in the dark: timber, water, roads, trails and names drawn on plain paper over the shape of the ground.',
      why: 'Read ridges, saddles and draws, and plan a walk in with the wind. The smallest download.',
      source: `${OPENSTREETMAP_INFO_SOURCE}; ${ELEVATION_INFO_SOURCE}`,
      accuracy:
        'As OpenStreetMap volunteers mapped it, so a creek or trail may be missing or a little off. The shading is drawn from about 10 m elevation.',
    },
    vintage: 'OpenStreetMap, rebuilt every week; USGS 3D Elevation Program',
  }),
  aerial: basemapLayer('aerial', BASEMAPS.aerial.label, 'imagery', [], {
    sourceLine: USGS_SOURCE,
    info: {
      shows: 'Photos taken from the air: timber, fields, water, roads and buildings.',
      why: 'Find edges, openings and funnels, and see the ground as it looks from a stand.',
      source: USGS_INFO_SOURCE,
      accuracy: 'About 2.4 m per pixel at the closest zoom. Closer in, the photo is enlarged.',
    },
    vintage: 'USDA NAIP photos, refreshed by state every 2 to 3 years',
  }),
};

type DrawnOverlayEntry = Pick<
  OverlayLayer,
  'group' | 'label' | 'sourceLine' | 'info' | 'vintage' | 'icon' | 'defaultOpacity'
> &
  Partial<Pick<OverlayLayer, 'legend'>>;

/**
 * Public land's legend: the classes the style draws PAD-US's manager types in (publicLand.ts
 * PUBLIC_LAND_MANAGERS, mapStyle.ts), each its palette colour (@huntclub/design publicLand) and its name,
 * in the order a hunter looks: federal, state, local and tribal ground, then conservation land,
 * then other or unknown. Six classes, far apart for every kind of colour vision, and named in
 * words, so colour is never the only cue.
 */
const PUBLIC_LAND_LEGEND: LayerLegend = {
  stops: PUBLIC_LAND_CLASSES.map((id) => ({
    label: PUBLIC_LAND_MANAGERS[id].label,
    color: publicLand.colors[id],
  })),
  note: 'Not a right to hunt',
};

/**
 * The drawn overlays' own words; the rest comes from the tile service each reads: a cached one is
 * saved on the phone with a download, an archive of ours is live only (with no signal, its row
 * says Needs signal).
 */
const DRAWN_OVERLAYS: Record<DrawnOverlayId, DrawnOverlayEntry> = {
  publicLand: {
    group: 'hunting',
    label: TILE_SERVICES.publicLand.label,
    icon: 'Trees',
    sourceLine: 'USGS PAD-US',
    info: {
      shows:
        'Land owned by federal, state and local agencies, tribes and conservation groups, shaded by who manages it.',
      why: 'Find public ground near you and where it meets private land, then look up the rules of the agency that manages it.',
      source: `USGS Gap Analysis Project, ${PADUS_RELEASE.name} (public domain), tiled by ${APP_NAME}`,
      accuracy:
        "Lines come from each agency and can be off by tens of feet or more; small tracts and easements may be missing. The access categories are approximate, and many local parks are unreviewed. Shading does not mean you may hunt there: check the managing agency's rules.",
    },
    vintage: `${PADUS_RELEASE.name}, published ${PADUS_RELEASE.published}`,
    defaultOpacity: 'medium',
    legend: PUBLIC_LAND_LEGEND,
  },
  hillshade: {
    group: 'terrain',
    label: 'Hillshade',
    icon: 'Mountain',
    sourceLine: 'USGS 3D Elevation Program',
    info: {
      shows: 'The ground lit from the northwest, so ridges, benches, draws and saddles stand out.',
      why: 'See where the ground funnels deer and where a bench or saddle hides under the timber.',
      source: ELEVATION_INFO_SOURCE,
      accuracy: 'Drawn from about 10 m elevation across the US. Closer in, it is enlarged.',
    },
    vintage: 'USGS 3D Elevation Program, as the AWS Terrain Tiles hold it',
    // Full: the presets' own strength, so switching it on is never fainter (UI Director 12-06).
    defaultOpacity: 'full',
  },
  water: {
    group: 'hunting',
    label: 'Water',
    icon: 'Droplets',
    sourceLine: 'OpenStreetMap',
    info: {
      shows: 'Creeks, rivers, ponds, lakes and wetlands in blue, with their names.',
      why: 'Find water, crossings and the wet ground deer bed beside, and plan around them.',
      source: OPENSTREETMAP_INFO_SOURCE,
      accuracy:
        'As OpenStreetMap volunteers mapped it, often from the USGS hydrography. Small creeks may be missing or run dry.',
    },
    vintage: 'OpenStreetMap, rebuilt every week',
    defaultOpacity: 'full',
  },
  contours: {
    group: 'terrain',
    label: TILE_SERVICES.contours.label,
    icon: 'Spline',
    sourceLine: 'USGS 3D Elevation Program',
    info: {
      shows:
        "Lines of equal height every 40 ft, with a heavier line and its elevation every 200 ft (2,200'). Zoomed in close, every 20 ft and 100 ft. Closer together where it is steep.",
      why: 'Read ridges, saddles and draws, and plan a walk in that keeps the wind and the climb right.',
      source: `USGS 3D Elevation Program, from the AWS Terrain Tiles (Tilezen); the lines drawn by ${APP_NAME}`,
      accuracy:
        'Drawn from about 10 m elevation, so a small rise or ditch may not show. They need signal on the phone, and show once the map is zoomed in to about a county.',
    },
    vintage:
      'USGS 3D Elevation Program, as the AWS Terrain Tiles hold it; lines drawn December 2026',
    defaultOpacity: 'full',
  },
  labels: {
    group: 'hunting',
    label: 'Places and boundaries',
    icon: 'MapPin',
    sourceLine: 'OpenStreetMap',
    info: {
      shows:
        'State and county lines, park and forest edges, and the names of towns, places, peaks and points of interest.',
      why: 'Find your land on the aerial: the county, the nearest town, then the roads to it.',
      source: OPENSTREETMAP_INFO_SOURCE,
      accuracy:
        'County lines and park or forest edges are not property lines, and a forest edge is no sign of public land: Public land is.',
    },
    vintage: 'OpenStreetMap, rebuilt every week',
    defaultOpacity: 'full',
  },
  roads: {
    group: 'hunting',
    label: 'Roads and trails',
    icon: 'Route',
    sourceLine: 'OpenStreetMap',
    info: {
      shows: 'Roads, 4WD and logging tracks and trails with their names, trails dashed.',
      why: 'Find the way in and out, and where other people will be.',
      source: OPENSTREETMAP_INFO_SOURCE,
      accuracy:
        'As OpenStreetMap volunteers mapped them. A road shown may be gated or closed, and is no right to cross private land.',
    },
    vintage: 'OpenStreetMap, rebuilt every week',
    defaultOpacity: 'full',
  },
};

function drawnOverlays(): Record<DrawnOverlayId, OverlayLayer> {
  const entry = (id: DrawnOverlayId): OverlayLayer => {
    const service = TILE_SERVICES[OVERLAY_SERVICES[id]];
    const { legend = null, ...words } = DRAWN_OVERLAYS[id];
    return {
      kind: 'overlay',
      id,
      ...words,
      offline: service.kind === 'cached' ? 'pack' : 'live-only',
      plan: 'free',
      attribution: service.attribution,
      web: true,
      defaultOn: false,
      legend,
    };
  };
  return Object.fromEntries(DRAWN_OVERLAY_IDS.map((id) => [id, entry(id)])) as Record<
    DrawnOverlayId,
    OverlayLayer
  >;
}

/** What the map draws over the basemap, each switched on and off. */
export const OVERLAY_LAYERS: Record<OverlayId, OverlayLayer> = {
  stands: {
    kind: 'overlay',
    id: 'stands',
    icon: 'LadderStand',
    group: 'club',
    label: 'Stands',
    sourceLine: 'Your club or party',
    info: {
      shows: 'Each stand, blind and spot your club or party has placed, and who is in it.',
      why: 'Pick an open stand and see which ones are taken before you walk in.',
      source: CLUB_SOURCE,
      accuracy:
        'Where the stand was placed: as close as the phone that placed it, often 5 to 15 m.',
    },
    vintage: 'Live over the mesh',
    offline: 'on-device',
    plan: 'free',
    attribution: null,
    web: true,
    defaultOn: true,
    defaultOpacity: null,
    legend: null,
  },
  // The club's zones. Its id stays `areas` (from when zones were areas): the hunter's saved
  // layer choices are keyed by it.
  areas: {
    kind: 'overlay',
    id: 'areas',
    icon: 'Pentagon',
    group: 'club',
    label: 'Club zones',
    sourceLine: CLUB_SOURCE,
    info: {
      shows: "The club's named zones, dashed, with their names.",
      why: 'Know which zone you are in and where the others are hunting.',
      source: CLUB_SOURCE,
      accuracy: 'As the club drew them. They are not survey lines.',
    },
    vintage: 'As the club last saved them',
    offline: 'on-device',
    plan: 'club',
    attribution: null,
    web: true,
    defaultOn: true,
    defaultOpacity: 'full',
    legend: null,
  },
  hunters: {
    kind: 'overlay',
    id: 'hunters',
    icon: 'Users',
    group: 'club',
    label: 'Hunters checked in',
    sourceLine: 'Over the mesh',
    info: {
      shows: 'Everyone checked in, with how long ago each was heard.',
      why: 'Know where the others are before you move or shoot.',
      source: 'Your party or club, by radio',
      accuracy: "As close as each hunter's phone, often 5 to 15 m. Older positions fade.",
    },
    vintage: 'Live over the mesh',
    offline: 'on-device',
    plan: 'free',
    attribution: null,
    web: false,
    defaultOn: true,
    defaultOpacity: null,
    legend: null,
  },
  scent: {
    kind: 'overlay',
    id: 'scent',
    icon: 'Wind',
    group: 'weather',
    label: 'Wind and your scent',
    sourceLine: 'National Weather Service',
    info: {
      shows: 'Where the wind is carrying your scent, as a cone from where you are.',
      why: 'Keep your scent off where the deer will come from.',
      source: 'NOAA National Weather Service forecast (public domain)',
      accuracy: 'The forecast wind for your spot. Wind in timber and draws swirls.',
    },
    vintage: 'The latest forecast, kept on the phone for when signal drops',
    offline: 'on-device',
    plan: 'free',
    attribution: null,
    web: false,
    defaultOn: true,
    defaultOpacity: null,
    legend: null,
  },
  ...drawnOverlays(),
};

const byGroup = (a: MapLayer, b: MapLayer) =>
  MAP_LAYER_GROUPS.indexOf(a.group) - MAP_LAYER_GROUPS.indexOf(b.group);

/** Every layer, in the picker's group order. */
export const MAP_LAYERS: readonly MapLayer[] = [
  ...Object.values(BASEMAP_LAYERS),
  ...OVERLAY_IDS.map((id) => OVERLAY_LAYERS[id]),
].sort(byGroup);

/**
 * The basemap every map starts on, in the app and on the web: Hunt Hybrid (owner decision,
 * 2026-12-05), the aerial a hunter finds their land on, with its roads, water and names.
 */
export const DEFAULT_BASEMAP_LAYER: BasemapLayerId = 'hybrid';

/**
 * The USGS basemap a basemap layer stands for where only a USGS raster will do: the club's map
 * pack drawn under it and the area a phone saved of it before the vector styles.
 */
export const baseOf = (id: BasemapLayerId): BasemapId => BASE_PACKS[BASEMAP_LAYERS[id].base];

/** The tile service a basemap layer is drawn on (the aerial, or the vector paper). */
export const baseService = (id: BasemapLayerId): TileServiceId =>
  BASE_SERVICES[BASEMAP_LAYERS[id].base];

/** The base a club map pack of a USGS basemap is drawn on (the inverse of `baseOf`'s packs). */
export const packBase = (id: BasemapId): BasemapBase =>
  BASEMAP_BASES.find((base) => BASE_PACKS[base] === id)!;

/** What a hunter chose in the picker, remembered per device. */
export type LayerChoices = {
  basemap: BasemapLayerId;
  on: Readonly<Record<OverlayId, boolean>>;
  opacity: Readonly<Record<OverlayId, OpacityStep>>;
  /**
   * The basemap presets' overlays the hunter switched off (Hybrid with no roads): kept across
   * basemaps, so roads turned off stay off on Topo too. Empty by default, and in a record stored
   * before it existed, so the presets draw whole.
   */
  presetOff: readonly DrawnOverlayId[];
  /**
   * The theme the chosen style always draws in (Night Scout: dark, Red light: red; MAP_STYLES),
   * else null: the map follows the app's theme (Topo is Night Scout in the dark). Null in a record
   * stored before it existed.
   */
  styleTheme: ThemeName | null;
  /** The overlays last turned on, newest first, at most RECENT_LIMIT. */
  recent: readonly OverlayId[];
};

/** How many Recent chips show. */
export const RECENT_LIMIT = 3;

const overlayRecord = <T>(value: (layer: OverlayLayer) => T): Record<OverlayId, T> =>
  Object.fromEntries(OVERLAY_IDS.map((id) => [id, value(OVERLAY_LAYERS[id])])) as Record<
    OverlayId,
    T
  >;

/** The catalog's defaults: Hybrid, each overlay as its entry says, nothing recent. */
export const DEFAULT_LAYER_CHOICES: LayerChoices = {
  basemap: DEFAULT_BASEMAP_LAYER,
  on: overlayRecord((layer) => layer.defaultOn),
  opacity: overlayRecord((layer) => layer.defaultOpacity ?? 'full'),
  presetOff: [],
  styleTheme: null,
  recent: [],
};

/** Chooses a basemap, drawn in the app's theme (`styleTheme` null). */
export const chooseBasemap = (choices: LayerChoices, basemap: BasemapLayerId): LayerChoices => ({
  ...choices,
  basemap,
  styleTheme: null,
});

/** A map style the picker lists: a basemap, in its own theme or the app's. */
export type MapStyleId = BasemapStyleId | 'aerial';
export type MapStyleEntry = {
  id: MapStyleId;
  /** Its name in the picker. */
  label: string;
  /** The basemap layer it draws (`LayerChoices.basemap`). */
  basemap: BasemapLayerId;
  /** The theme it always draws in (`LayerChoices.styleTheme`), or null: the app's. */
  theme: ThemeName | null;
};

/**
 * The style catalog in the picker's order (the UI Director's review, 2026-12-06: Night Scout and
 * red light by name): the three basemaps in the app's theme (Topo is Night Scout in the dark),
 * then Night Scout and Red light, Topo's paper in their own themes whatever the app's. A style
 * named for a palette takes its name (Night Scout, Red light); the basemaps keep their labels.
 */
export const MAP_STYLES: readonly MapStyleEntry[] = [
  { id: 'hybrid', label: BASEMAP_LAYERS.hybrid.label, basemap: 'hybrid', theme: null },
  { id: 'topo', label: BASEMAP_LAYERS.topo.label, basemap: 'topo', theme: null },
  { id: 'aerial', label: BASEMAP_LAYERS.aerial.label, basemap: 'aerial', theme: null },
  { id: 'nightScout', label: basemapPalettes.nightScout.name, basemap: 'topo', theme: 'dark' },
  { id: 'redLight', label: basemapPalettes.redLight.name, basemap: 'topo', theme: 'red' },
];

/** A style by its id. */
export const mapStyleEntry = (id: MapStyleId): MapStyleEntry =>
  MAP_STYLES.find((entry) => entry.id === id)!;

/** Chooses a style: its basemap, in its theme. */
export const chooseMapStyle = (choices: LayerChoices, id: MapStyleId): LayerChoices => {
  const entry = mapStyleEntry(id);
  return { ...chooseBasemap(choices, entry.basemap), styleTheme: entry.theme };
};

/** Whether the choices draw a style (the picker rings it). */
export const isMapStyleChosen = (choices: LayerChoices, entry: MapStyleEntry): boolean =>
  choices.basemap === entry.basemap && choices.styleTheme === entry.theme;

/**
 * The theme the map is drawn in: the chosen style's own, else the app's. The app's red light wins
 * over every style, so nothing on the map is bright before dawn.
 */
export const mapTheme = (styleTheme: ThemeName | null, appTheme: ThemeName): ThemeName =>
  appTheme === 'red' ? 'red' : (styleTheme ?? appTheme);

/**
 * The club map's defaults (the app's club map editor, the web admin's club maps): the catalog's,
 * Hybrid, so an admin finding the property sees states, counties, towns and roads over the photos
 * (UAT 2026-12-05, "How am I supposed to find my land on this?"). Reset to default in their
 * pickers comes back here.
 * @alias DEFAULT_LAYER_CHOICES
 */
export const CLUB_MAP_LAYER_CHOICES: LayerChoices = DEFAULT_LAYER_CHOICES;

/** Whether a basemap's preset draws an overlay (Hybrid's and Topo's roads). */
export const inPreset = (basemap: BasemapLayerId, id: OverlayId): id is DrawnOverlayId =>
  isDrawnOverlay(id) && BASEMAP_LAYERS[basemap].adds.includes(id);

/** The overlays any basemap's preset draws. */
const PRESET_OVERLAYS: ReadonlySet<OverlayId> = new Set(
  BASEMAP_LAYER_IDS.flatMap((id) => BASEMAP_LAYERS[id].adds),
);

/**
 * Whether the map draws an overlay now, which its row's switch reads: switched on, or part of
 * the basemap's preset and not switched off (Hybrid's roads read on, and turn off).
 */
export const isOverlayOn = (choices: LayerChoices, id: OverlayId): boolean =>
  choices.on[id] || (inPreset(choices.basemap, id) && !choices.presetOff.includes(id));

/**
 * Turns an overlay on or off; turning one on puts it first in Recent. A preset's overlay turned
 * off stays off on every basemap (`presetOff`) until it is turned on again.
 */
export function switchOverlay(choices: LayerChoices, id: OverlayId, on: boolean): LayerChoices {
  const presetOff = choices.presetOff.filter((r) => r !== id);
  return {
    ...choices,
    on: { ...choices.on, [id]: on },
    presetOff:
      !on && isDrawnOverlay(id) && PRESET_OVERLAYS.has(id) ? [...presetOff, id] : presetOff,
    recent: on
      ? [id, ...choices.recent.filter((r) => r !== id)].slice(0, RECENT_LIMIT)
      : choices.recent,
  };
}

export const setOverlayOpacity = (
  choices: LayerChoices,
  id: OverlayId,
  step: OpacityStep,
): LayerChoices => ({ ...choices, opacity: { ...choices.opacity, [id]: step } });

/**
 * Reset to default: the map's defaults (the catalog's, or the club map's), switches and opacity.
 * Recent is history and stays.
 */
export const resetLayerChoices = (
  choices: LayerChoices,
  defaults: LayerChoices = DEFAULT_LAYER_CHOICES,
): LayerChoices => ({ ...defaults, recent: choices.recent });

/** Whether the choices are the map's defaults (Reset has nothing to do). */
export const isDefaultLayerChoices = (
  choices: LayerChoices,
  defaults: LayerChoices = DEFAULT_LAYER_CHOICES,
): boolean =>
  choices.basemap === defaults.basemap &&
  choices.styleTheme === defaults.styleTheme &&
  choices.presetOff.length === defaults.presetOff.length &&
  choices.presetOff.every((id) => defaults.presetOff.includes(id)) &&
  OVERLAY_IDS.every(
    (id) => choices.on[id] === defaults.on[id] && choices.opacity[id] === defaults.opacity[id],
  );

/** How opaque the map draws an overlay (1 for one always drawn whole). */
export const overlayOpacity = (choices: LayerChoices, id: OverlayId): number =>
  OVERLAY_LAYERS[id].defaultOpacity === null ? 1 : OPACITY_STEP_VALUES[choices.opacity[id]];

/** A part of the map: its base (the aerial or the paper), or a drawn overlay. */
export type MapPart = BasemapBase | DrawnOverlayId;

/** One part the map draws, at an opacity. */
export type MapDraw = { part: MapPart; opacity: number };

/**
 * Every part the map draws now, bottom first: the basemap's base, then each drawn overlay in
 * DRAWN_OVERLAY_IDS' order that is on (`isOverlayOn`: switched on, or the basemap's preset and
 * not switched off), once, at its row's opacity. All of it goes under the club's zones, the
 * property line, stands, names and hunters. The app's map and the web's draw this one list
 * (mapStyle.ts `buildMapStyle`).
 */
export function mapDraws(choices: LayerChoices): MapDraw[] {
  const overlays = DRAWN_OVERLAY_IDS.filter((id) => isOverlayOn(choices, id)).map(
    (id): MapDraw => ({ part: id, opacity: overlayOpacity(choices, id) }),
  );
  return [{ part: BASEMAP_LAYERS[choices.basemap].base, opacity: 1 }, ...overlays];
}

/**
 * The tile services the map reads now, each once, bottom first. A download on the phone saves the
 * cached ones among them (`savedServicesDrawn`).
 */
export const servicesDrawn = (choices: LayerChoices): TileServiceId[] => [
  ...new Set(mapDraws(choices).map((d) => partService(d.part))),
];

/** The cached services the map reads now: a download on the phone saves these. Our archives never are. */
export const savedServicesDrawn = (choices: LayerChoices): TileServiceId[] =>
  servicesDrawn(choices).filter((id) => TILE_SERVICES[id].kind === 'cached');

/**
 * At most this many overlays the map draws are switched on at once (docs/research/
 * map-layers-2026-12-05.md "Performance": panning stays smooth). A basemap preset's own overlays
 * do not count: they are part of the basemap, and one switched on too is drawn once.
 */
export const OVERLAY_LIMIT = 4;

/**
 * Turning `id` on would pass the limit: the drawn overlays that are on, one of which the hunter
 * picks to turn off first ("Turn one off"). Empty when there is room (or `id` is not drawn).
 * The app and the web pass OVERLAY_LIMIT.
 */
export function overlaysToMakeRoom(
  choices: LayerChoices,
  id: OverlayId,
  limit: number,
): DrawnOverlayId[] {
  if (!isDrawnOverlay(id) || isOverlayOn(choices, id)) return [];
  const on = DRAWN_OVERLAY_IDS.filter((r) => choices.on[r] && !inPreset(choices.basemap, r));
  return on.length >= limit ? on : [];
}

/** Makes room: turns `off` off, then `on` on (first in Recent). */
export const swapOverlay = (choices: LayerChoices, off: OverlayId, on: OverlayId): LayerChoices =>
  switchOverlay(switchOverlay(choices, off, false), on, true);

/** The "Turn one off" prompt's words (the app's sheet and the web's dialog). */
export const OVERLAY_LIMIT_PROMPT = {
  title: 'Turn one off',
  body: (label: string) =>
    `Up to ${OVERLAY_LIMIT} map overlays show at once, so the map stays quick. Pick one to turn off for ${label}.`,
  cancel: 'Keep as is',
  /** A row's spoken name. */
  turnOff: (label: string) => `Turn off ${label}`,
} as const;

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value);

/**
 * Stored choices read back (the phone's database, the browser's localStorage): anything missing,
 * unknown or malformed falls back to the default, so an old or damaged record never breaks the map.
 */
export function parseLayerChoices(
  raw: unknown,
  defaults: LayerChoices = DEFAULT_LAYER_CHOICES,
): LayerChoices {
  const record = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const field = (name: string) =>
    (record[name] && typeof record[name] === 'object' ? record[name] : {}) as Record<
      string,
      unknown
    >;
  const on = field('on');
  const opacity = field('opacity');
  const recent = Array.isArray(record.recent) ? record.recent : [];
  const presetOff = Array.isArray(record.presetOff) ? record.presetOff : defaults.presetOff;
  return {
    basemap: isOneOf(BASEMAP_LAYER_IDS, record.basemap) ? record.basemap : defaults.basemap,
    on: overlayRecord((layer) =>
      typeof on[layer.id] === 'boolean' ? (on[layer.id] as boolean) : defaults.on[layer.id],
    ),
    opacity: overlayRecord((layer) => {
      const step = opacity[layer.id];
      return isOneOf(OPACITY_STEPS, step) ? step : defaults.opacity[layer.id];
    }),
    presetOff: [
      ...new Set(presetOff.filter((id): id is DrawnOverlayId => isOneOf(DRAWN_OVERLAY_IDS, id))),
    ],
    styleTheme: isOneOf(THEME_NAMES, record.styleTheme) ? record.styleTheme : defaults.styleTheme,
    recent: [...new Set(recent.filter((id): id is OverlayId => isOneOf(OVERLAY_IDS, id)))].slice(
      0,
      RECENT_LIMIT,
    ),
  };
}

/** The layers drawn now: the basemap, then each overlay that is on. */
export const layersOn = (choices: LayerChoices): MapLayer[] => [
  BASEMAP_LAYERS[choices.basemap],
  ...OVERLAY_IDS.filter((id) => isOverlayOn(choices, id)).map((id) => OVERLAY_LAYERS[id]),
];

/**
 * The Map data line under the layers (the app's sheet and the web's panel): the credit of what
 * the map draws (mapCredit.ts `creditLine`), with a button that shows their full credit
 * (`layerAttribution`) under it, so Hybrid's runs to one line, not nine, until asked for.
 */
export const MAP_DATA_WORDS = {
  label: 'Map data',
  show: 'Show full credits',
  hide: 'Hide full credits',
} as const;

/** The picker's full Map data line: each layer that is on and needs one, its whole credit. */
export const layerAttribution = (choices: LayerChoices): string =>
  [...new Set(layersOn(choices).flatMap((layer) => layer.attribution ?? []))].join(' ');

/**
 * The full Map data line of a map: its layers' (`layerAttribution`), then its club pack's where
 * the layers' do not already hold it.
 */
export function mapAttribution(choices: LayerChoices, pack?: TileService | null): string {
  const layers = layerAttribution(choices);
  if (!pack || layers.includes(pack.attribution)) return layers;
  return layers ? `${layers} ${pack.attribution}` : pack.attribution;
}

export type LayerBadge = { label: 'Offline' | 'Needs signal'; tone: 'success' | 'warning' };

export const OFFLINE_BADGE: LayerBadge = { label: 'Offline', tone: 'success' };
export const NEEDS_SIGNAL_BADGE: LayerBadge = { label: 'Needs signal', tone: 'warning' };

/**
 * The row's badge in the app: Offline when it works with no signal on this phone (drawn on the
 * phone, or saved there). A layer that must be fetched says Needs signal only while the phone has
 * none (`signal` false); with signal, or before the first look has answered (null), it has no
 * badge, since it loads as it is (Overcastly Design audit, P0: a warning on 4 of 5 basemaps in
 * the normal, online state). The web admin shows none (null): it is online by nature, and a
 * warning on every row reads as an error there (UI Director, 2026-12-06).
 */
export function layerBadge(
  layer: MapLayer,
  saved: boolean,
  surface: LayerPickerOptions['surface'] = 'app',
  signal: boolean | null = null,
): LayerBadge | null {
  if (surface === 'web') return null;
  if (layer.offline === 'on-device') return OFFLINE_BADGE;
  if (layer.offline === 'pack' && saved) return OFFLINE_BADGE;
  return signal === false ? NEEDS_SIGNAL_BADGE : null;
}

/** A row's note on the web for a layer only the app draws (greyed, never hidden). */
export const APP_ONLY_NOTE = 'Available in the app';

/**
 * A row's note, app and web, for a layer whose archive is not on the tile host yet (its build
 * has not finished: `hostedArchivePresence` says missing), so the row says so instead of the
 * map drawing nothing.
 */
export const NOT_AVAILABLE_YET_NOTE = 'Not available yet';

/** An overlay's row in the picker. */
export type OverlayRow = {
  layer: OverlayLayer;
  on: boolean;
  /** Offline or Needs signal (the app's, `layerBadge`); null on the web, or for none. */
  badge: LayerBadge | null;
  /** The opacity control's step while it is on (null: no control, the layer is drawn whole). */
  opacity: OpacityStep | null;
  /** Why it cannot be switched here (the row is greyed and says so), else null. */
  unavailable: string | null;
  /** Its legend, while it is on and has one: the row offers Legend (shows the chip again). */
  legend: LayerLegend | null;
};

/** A style in the Basemap group: its catalog entry, the basemap it draws, chosen or not. */
export type BasemapRow = {
  style: MapStyleEntry;
  layer: BasemapLayer;
  selected: boolean;
  badge: LayerBadge | null;
};

export type OverlayGroup = { id: MapLayerGroup; label: string; rows: OverlayRow[] };

export type LayerPicker = {
  /** The Basemap group's choices. */
  basemaps: BasemapRow[];
  /** Recent chips: the overlays last turned on that this picker can switch. */
  recent: OverlayRow[];
  /** The other groups in order, each with at least one row. */
  groups: OverlayGroup[];
  /** Reset to default has something to do. */
  canReset: boolean;
};

export type LayerPickerOptions = {
  /** The app or the web admin: the web greys the layers only the app draws. */
  surface: 'app' | 'web';
  /** Whether a basemap or a cached overlay works offline here (saved on the phone, or the club's pack). */
  saved?: (service: TileServiceId) => boolean;
  /** Overlays this map has nothing for (no club zones drawn): their rows are left out. */
  hidden?: readonly OverlayId[];
  /** Hosted archives not on the tile host yet (`hostedArchivePresence`): their rows say so. */
  missing?: readonly TileServiceId[];
  /**
   * Whether the phone has signal now (`checkTileHost`): false, and a layer it has not saved says
   * Needs signal; true, or null (not known yet), and it has no badge (`layerBadge`).
   */
  signal?: boolean | null;
  /** What Reset to default goes back to (the club map's Hybrid); the catalog's defaults unless set. */
  defaults?: LayerChoices;
};

/** What the picker shows, from the catalog and the choices: one model for the app and the web. */
export function layerPicker(choices: LayerChoices, options: LayerPickerOptions): LayerPicker {
  const saved = options.saved ?? (() => false);
  const hidden = new Set(options.hidden ?? []);
  const missing = new Set(options.missing ?? []);
  const signal = options.signal ?? null;
  const row = (layer: OverlayLayer): OverlayRow => {
    const unavailable =
      options.surface === 'web' && !layer.web
        ? APP_ONLY_NOTE
        : isDrawnOverlay(layer.id) && missing.has(OVERLAY_SERVICES[layer.id])
          ? NOT_AVAILABLE_YET_NOTE
          : null;
    const on = unavailable === null && isOverlayOn(choices, layer.id);
    return {
      layer,
      on,
      badge: layerBadge(
        layer,
        isDrawnOverlay(layer.id) && saved(OVERLAY_SERVICES[layer.id]),
        options.surface,
        signal,
      ),
      opacity: on && layer.defaultOpacity !== null ? choices.opacity[layer.id] : null,
      unavailable,
      legend: on ? layer.legend : null,
    };
  };
  const rows = OVERLAY_IDS.filter((id) => !hidden.has(id)).map((id) => row(OVERLAY_LAYERS[id]));
  return {
    basemaps: MAP_STYLES.map((style) => {
      const layer = BASEMAP_LAYERS[style.basemap];
      return {
        style,
        layer,
        selected: isMapStyleChosen(choices, style),
        // Offline once everything it saves with a download is saved (Hybrid: its elevation too).
        badge: layerBadge(layer, savedServices(layer).every(saved), options.surface, signal),
      };
    }),
    recent: choices.recent.flatMap((id) => {
      const found = rows.find((r) => r.layer.id === id);
      return found && found.unavailable === null ? [found] : [];
    }),
    groups: MAP_LAYER_GROUPS.filter((g) => g !== 'basemap').flatMap((id) => {
      const inGroup = rows.filter((r) => r.layer.group === id);
      return inGroup.length ? [{ id, label: MAP_LAYER_GROUP_LABELS[id], rows: inGroup }] : [];
    }),
    canReset: !isDefaultLayerChoices(choices, options.defaults),
  };
}

/** A square mile (640 acres) at mid-US latitude, for the Info sheet's download size. */
const SQUARE_MILE_DEGREES = { lat: 40, lon: -95, side: 1609.344 / 111_320 } as const;

/** About how much a square mile of these tile services takes saved on the phone, every zoom. */
export function bytesPerSquareMile(services: readonly TileServiceId[]): number {
  const { lat, lon, side } = SQUARE_MILE_DEGREES;
  const wide = side / Math.cos((lat * Math.PI) / 180);
  const bounds = [lon, lat, lon + wide, lat + side] as const;
  return services.reduce(
    (sum, id) =>
      sum + estimatePack(bounds, DOWNLOAD_LIMITS.minZoom, DOWNLOAD_LIMITS.maxZoom, id).bytes,
    0,
  );
}

/** What a layer saves on the phone with a download: a basemap's cached services, a cached overlay's. */
export function savedServices(layer: MapLayer): TileServiceId[] {
  const services =
    layer.kind === 'basemap'
      ? basemapServices(layer)
      : isDrawnOverlay(layer.id)
        ? [OVERLAY_SERVICES[layer.id]]
        : [];
  return services.filter((id) => TILE_SERVICES[id].kind === 'cached');
}

/** One line of a layer's Info sheet. */
export type LayerInfoLine = { term: string; text: string };

/** A layer's Info sheet, line by line: the same words in the app and on the web. */
export function layerInfoLines(layer: MapLayer): LayerInfoLine[] {
  const offline =
    layer.offline === 'on-device'
      ? 'Yes. It works with no signal.'
      : layer.offline === 'live-only'
        ? 'No. It needs signal.'
        : savedServices(layer).length
          ? `Yes, once saved on the phone: about ${formatBytes(bytesPerSquareMile(savedServices(layer)))} per square mile (640 acres).`
          : 'Yes, once saved on the phone.';
  return [
    { term: 'What it shows', text: layer.info.shows },
    { term: 'Why it matters', text: layer.info.why },
    { term: 'Source', text: layer.info.source },
    { term: 'Data date', text: layer.vintage },
    { term: 'Accuracy', text: layer.info.accuracy },
    { term: 'Offline', text: offline },
    ...(layer.attribution ? [{ term: 'Map data', text: layer.attribution }] : []),
  ];
}

/** The Info button's spoken name for a layer. */
export const layerInfoLabel = (layer: MapLayer): string => `About ${layer.label}`;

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
