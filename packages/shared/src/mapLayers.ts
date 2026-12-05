// The map layer catalog (docs/research/map-layers-2026-12-05.md "Layer picker spec"): every
// layer the app's Layers sheet and the web's Layers panel offer, in one list, and the one picker
// model both render from. No layer exists outside MAP_LAYERS. The tiles themselves come from
// TILE_SERVICES (maps.ts: BASEMAPS, which the club map-pack builder also reads, and OVERLAY_TILES).

import { PUBLIC_LAND_CLASSES, publicLand } from '@huntclub/design/publicLand';

import type { StandTypeIconName } from './enums';
import {
  BASEMAPS,
  DOWNLOAD_LIMITS,
  estimatePack,
  formatBytes,
  OVERLAY_TILE_IDS,
  OVERLAY_TILES,
  PUBLIC_LAND_MANAGERS,
  TILE_SERVICES,
  type BasemapId,
  type OverlayTilesId,
  type TileServiceId,
} from './maps';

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
  /** Short credit on the map's footer line while the layer is on (null: none needed). */
  credit: string | null;
  /** The full credit in the picker's Map data line (null: none needed). */
  attribution: string | null;
  /** The web admin draws it too; otherwise its row there is greyed, never hidden. */
  web: boolean;
};

/** One raster the map draws for a basemap, bottom first. */
export type BasemapDraw = { basemap: BasemapId; opacity: number };

/** One raster overlay drawn at an opacity: a preset's part, or an overlay switched on. */
export type OverlayDraw = { overlay: RasterOverlayId; opacity: number };

export const BASEMAP_LAYER_IDS = ['aerial', 'topo', 'hybrid'] as const;
export type BasemapLayerId = (typeof BASEMAP_LAYER_IDS)[number];

export type BasemapLayer = LayerCommon & {
  kind: 'basemap';
  id: BasemapLayerId;
  /** The USGS basemaps it draws, bottom first: a preset of sources, never a source of its own. */
  draws: readonly [BasemapDraw, ...BasemapDraw[]];
  /** The raster overlays a preset draws over them (Hybrid's hillshade, contours and roads). */
  adds: readonly OverlayDraw[];
};

/** The overlays drawn from raster tiles over the basemap (OVERLAY_TILES): one id for both. */
export const RASTER_OVERLAY_IDS = OVERLAY_TILE_IDS;
export type RasterOverlayId = OverlayTilesId;

/**
 * Every overlay, in the order its rows show within a group: the marks and the wind, then the
 * raster overlays (Hunting: places and boundaries, public land, roads and trails, water; Terrain:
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
] as const satisfies readonly (string | RasterOverlayId)[];
export type OverlayId = (typeof OVERLAY_IDS)[number];

/** Whether an overlay (or a tile service) is one of the raster overlays. */
export const isRasterOverlay = (id: string): id is RasterOverlayId =>
  (RASTER_OVERLAY_IDS as readonly string[]).includes(id);

/**
 * The order raster overlays draw in, bottom first: public land's fills, the shading over them,
 * then the water, the contours over both, the roads and their names, and the place names and
 * boundaries on top (OVERLAY_TILE_IDS' order).
 */
export const RASTER_DRAW_ORDER: readonly RasterOverlayId[] = OVERLAY_TILE_IDS;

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
 * Hybrid (docs/research/map-layers-2026-12-05.md "Hybrid done right"): the aerial, with the
 * hillshade faint over it so the ground's shape reads without washing out the photo, the contours
 * at their own default (Medium), and the roads and trails and the places and boundaries with
 * their names, whole: imagery a hunter can find their land on (UAT 2026-12-05).
 */
const HYBRID_HILLSHADE_OPACITY = 0.2;

const USGS_SOURCE = 'USGS The National Map';
const USGS_INFO_SOURCE = 'U.S. Geological Survey, The National Map (public domain)';
const CLUB_SOURCE = 'Your club';

/** A basemap layer's rasters at their opacity, bottom first: its basemaps, then its preset's overlays. */
export const basemapDraws = (layer: Pick<BasemapLayer, 'draws' | 'adds'>): RasterDraw[] => [
  ...layer.draws.map((d) => ({ service: d.basemap, opacity: d.opacity })),
  ...layer.adds.map((d) => ({ service: d.overlay, opacity: d.opacity })),
];

/** The tile services a basemap layer draws, bottom first. */
export const basemapServices = (layer: Pick<BasemapLayer, 'draws' | 'adds'>): TileServiceId[] =>
  basemapDraws(layer).map((d) => d.service);

const servicesCredit = (services: readonly TileServiceId[]) =>
  joinCredits(services.map((id) => TILE_SERVICES[id].credit));
const servicesAttribution = (services: readonly TileServiceId[]) =>
  [...new Set(services.map((id) => TILE_SERVICES[id].attribution))].join(' ');

function basemapLayer(
  id: BasemapLayerId,
  label: string,
  draws: BasemapLayer['draws'],
  adds: BasemapLayer['adds'],
  rest: Pick<LayerCommon, 'info' | 'vintage'>,
): BasemapLayer {
  const services = basemapServices({ draws, adds });
  return {
    kind: 'basemap',
    id,
    group: 'basemap',
    label,
    sourceLine: USGS_SOURCE,
    offline: 'pack',
    plan: 'free',
    credit: servicesCredit(services),
    attribution: servicesAttribution(services),
    web: true,
    draws,
    adds,
    ...rest,
  };
}

/** The basemaps, one picked at a time. */
export const BASEMAP_LAYERS: Record<BasemapLayerId, BasemapLayer> = {
  aerial: basemapLayer('aerial', BASEMAPS.aerial.label, [{ basemap: 'aerial', opacity: 1 }], [], {
    info: {
      shows: 'Photos taken from the air: timber, fields, water, roads and buildings.',
      why: 'Find edges, openings and funnels, and see the ground as it looks from a stand.',
      source: USGS_INFO_SOURCE,
      accuracy: 'About 2.4 m per pixel at the closest zoom. Closer in, the photo is enlarged.',
    },
    vintage: 'USDA NAIP photos, refreshed by state every 2 to 3 years',
  }),
  topo: basemapLayer('topo', BASEMAPS.topo.label, [{ basemap: 'topo', opacity: 1 }], [], {
    info: {
      shows: 'Contour lines, creeks, roads, trails and place names on a paper-style map.',
      why: 'Read ridges, saddles and draws, and plan a walk in with the wind.',
      source: USGS_INFO_SOURCE,
      accuracy: 'Contours and roads are drawn for about 1:24,000, so allow tens of feet.',
    },
    vintage: 'Updated by USGS continuously; each dataset has its own date',
  }),
  hybrid: basemapLayer(
    'hybrid',
    'Hybrid',
    [{ basemap: 'aerial', opacity: 1 }],
    [
      { overlay: 'hillshade', opacity: HYBRID_HILLSHADE_OPACITY },
      { overlay: 'contours', opacity: OPACITY_STEP_VALUES.medium },
      { overlay: 'roads', opacity: OPACITY_STEP_VALUES.full },
      { overlay: 'labels', opacity: OPACITY_STEP_VALUES.full },
    ],
    {
      info: {
        shows:
          'The aerial photos with faint hillshade, contour lines, roads and trails, and state and county lines with the names of states, counties, cities and towns.',
        why: 'Find your land on the photos, then see cover and terrain together: where the timber meets the ridge, and how to get there.',
        source: USGS_INFO_SOURCE,
        accuracy:
          'As Aerial, Hillshade, Contours, Roads and trails, and Places and boundaries. It is made on the phone from them, not a download of its own. With no signal the contours, roads and names do not show.',
      },
      vintage: 'As Aerial, Hillshade, Contours, Roads and trails, and Places and boundaries',
    },
  ),
};

type RasterOverlayEntry = Pick<
  OverlayLayer,
  'group' | 'sourceLine' | 'info' | 'vintage' | 'icon' | 'defaultOpacity'
> &
  Partial<Pick<OverlayLayer, 'legend'>>;

/**
 * Public land's legend: the classes our renderer draws PAD-US with (maps.ts
 * PUBLIC_LAND_DYNAMIC_LAYERS), each its palette colour (@huntclub/design publicLand) and its name,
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
 * The raster overlays' own words; the rest comes from their tile service: a cached one is saved
 * on the phone with a download, an export is live only (its row says Needs signal).
 */
const RASTER_OVERLAYS: Record<RasterOverlayId, RasterOverlayEntry> = {
  publicLand: {
    group: 'hunting',
    icon: 'Trees',
    sourceLine: 'USGS PAD-US',
    info: {
      shows:
        'Land owned by federal, state and local agencies, tribes and conservation groups, shaded by who manages it.',
      why: 'Find public ground near you and where it meets private land, then look up the rules of the agency that manages it.',
      source: 'USGS Gap Analysis Project, PAD-US 4',
      accuracy:
        "Lines come from each agency and can be off by tens of feet or more; small tracts and easements may be missing. The access categories are approximate, and many local parks are unreviewed. Shading does not mean you may hunt there: check the managing agency's rules.",
    },
    vintage: 'PAD-US 4, published 2024, from agency data up to September 2023',
    defaultOpacity: 'medium',
    legend: PUBLIC_LAND_LEGEND,
  },
  hillshade: {
    group: 'terrain',
    icon: 'Mountain',
    sourceLine: 'USGS 3D Elevation Program',
    info: {
      shows: 'The ground lit from the northwest, so ridges, benches, draws and saddles stand out.',
      why: 'See where the ground funnels deer and where a bench or saddle hides under the timber.',
      source: USGS_INFO_SOURCE,
      accuracy:
        'Drawn from lidar where USGS has it (1 to 3 m), else 10 m elevation. Closer in, it is enlarged.',
    },
    vintage: 'USGS 3D Elevation Program; the shading was last refreshed September 2025',
    defaultOpacity: 'low',
  },
  water: {
    group: 'hunting',
    icon: 'Droplets',
    sourceLine: 'USGS National Hydrography',
    info: {
      shows: 'Creeks, rivers, ponds, lakes and wetlands in blue, with their names.',
      why: 'Find water, crossings and the wet ground deer bed beside, and plan around them.',
      source: USGS_INFO_SOURCE,
      accuracy: 'Mapped for about 1:24,000, so allow tens of feet. Small creeks may run dry.',
    },
    vintage: 'USGS National Hydrography Dataset; last refreshed September 2026',
    defaultOpacity: 'full',
  },
  contours: {
    group: 'terrain',
    icon: 'Spline',
    sourceLine: 'USGS 3D Elevation Program',
    info: {
      shows: 'Lines of equal height with the elevation in feet, closer together where it is steep.',
      why: 'Read ridges, saddles and draws, and plan a walk in that keeps the wind and the climb right.',
      source: USGS_INFO_SOURCE,
      accuracy:
        'Drawn from 3D Elevation Program data, every 10 to 50 ft closer in. They show once the map is about 7 miles across or closer.',
    },
    vintage: 'USGS 3D Elevation Program; last refreshed October 2026',
    defaultOpacity: 'medium',
  },
  labels: {
    group: 'hunting',
    icon: 'MapPin',
    sourceLine: 'USGS National Boundaries',
    info: {
      shows:
        'State and county lines, and the names of states, counties, cities, towns and other places.',
      why: 'Find your land on the aerial: the county, the nearest town, then the roads to it.',
      source: USGS_INFO_SOURCE,
      accuracy:
        'County and town lines are not property lines. Names show from a few states across, county lines from about a state across.',
    },
    vintage: 'USGS National Boundaries Dataset; last refreshed October 2026',
    defaultOpacity: 'full',
  },
  roads: {
    group: 'hunting',
    icon: 'Route',
    sourceLine: 'USGS National Transportation',
    info: {
      shows: 'Roads, 4WD roads and trails with their names and Forest Service road numbers.',
      why: 'Find the way in and out, and where other people will be.',
      source: 'U.S. Geological Survey, The National Map; U.S. Census Bureau; U.S. Forest Service',
      accuracy:
        'From Census and Forest Service road data. A road shown may be gated or closed, and is no right to cross private land.',
    },
    vintage: 'USGS National Transportation Dataset; last refreshed October 2026',
    defaultOpacity: 'full',
  },
};

function rasterOverlays(): Record<RasterOverlayId, OverlayLayer> {
  const entry = (id: RasterOverlayId): OverlayLayer => {
    const service = OVERLAY_TILES[id];
    const { legend = null, ...words } = RASTER_OVERLAYS[id];
    return {
      kind: 'overlay',
      id,
      label: service.label,
      ...words,
      offline: service.kind === 'cached' ? 'pack' : 'live-only',
      plan: 'free',
      credit: service.credit,
      attribution: service.attribution,
      web: true,
      defaultOn: false,
      legend,
    };
  };
  return Object.fromEntries(RASTER_OVERLAY_IDS.map((id) => [id, entry(id)])) as Record<
    RasterOverlayId,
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
    credit: null,
    attribution: null,
    web: true,
    defaultOn: true,
    defaultOpacity: null,
    legend: null,
  },
  areas: {
    kind: 'overlay',
    id: 'areas',
    icon: 'Pentagon',
    group: 'club',
    label: 'Club areas',
    sourceLine: CLUB_SOURCE,
    info: {
      shows: "The club's named areas, dashed, with their names.",
      why: 'Know which area you are in and where the others are hunting.',
      source: CLUB_SOURCE,
      accuracy: 'As the club drew them. They are not survey lines.',
    },
    vintage: 'As the club last saved them',
    offline: 'on-device',
    plan: 'club',
    credit: null,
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
    credit: null,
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
    credit: null,
    attribution: null,
    web: false,
    defaultOn: true,
    defaultOpacity: null,
    legend: null,
  },
  ...rasterOverlays(),
};

const byGroup = (a: MapLayer, b: MapLayer) =>
  MAP_LAYER_GROUPS.indexOf(a.group) - MAP_LAYER_GROUPS.indexOf(b.group);

/** Every layer, in the picker's group order. */
export const MAP_LAYERS: readonly MapLayer[] = [
  ...Object.values(BASEMAP_LAYERS),
  ...OVERLAY_IDS.map((id) => OVERLAY_LAYERS[id]),
].sort(byGroup);

/** The basemap every map starts on: aerial, the picture the design is drawn for. */
export const DEFAULT_BASEMAP_LAYER: BasemapLayerId = 'aerial';

/** The USGS basemap under a basemap layer: its map pack, offline area and light paper are this one's. */
export const baseOf = (id: BasemapLayerId): BasemapId => BASEMAP_LAYERS[id].draws[0].basemap;

/** Credits joined into one line, each part once ("USDA, USGS The National Map"). */
function joinCredits(credits: readonly (string | null)[]): string {
  const parts = credits.flatMap((c) => (c ? c.split(', ') : []));
  return [...new Set(parts)].join(', ');
}

/** What a hunter chose in the picker, remembered per device. */
export type LayerChoices = {
  basemap: BasemapLayerId;
  on: Readonly<Record<OverlayId, boolean>>;
  opacity: Readonly<Record<OverlayId, OpacityStep>>;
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

/** The catalog's defaults: Aerial, each overlay as its entry says, nothing recent. */
export const DEFAULT_LAYER_CHOICES: LayerChoices = {
  basemap: DEFAULT_BASEMAP_LAYER,
  on: overlayRecord((layer) => layer.defaultOn),
  opacity: overlayRecord((layer) => layer.defaultOpacity ?? 'full'),
  recent: [],
};

export const chooseBasemap = (choices: LayerChoices, basemap: BasemapLayerId): LayerChoices => ({
  ...choices,
  basemap,
});

/**
 * The club map's defaults (the app's club map editor, the web admin's club maps): Hybrid, so an
 * admin finding the property sees states, counties, towns and roads over the photos (UAT
 * 2026-12-05, "How am I supposed to find my land on this?"); the overlays as the catalog says.
 * Reset to default in their pickers comes back here.
 */
export const CLUB_MAP_LAYER_CHOICES: LayerChoices = chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid');

/** Turns an overlay on or off; turning one on puts it first in Recent. */
export function switchOverlay(choices: LayerChoices, id: OverlayId, on: boolean): LayerChoices {
  return {
    ...choices,
    on: { ...choices.on, [id]: on },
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
  OVERLAY_IDS.every(
    (id) => choices.on[id] === defaults.on[id] && choices.opacity[id] === defaults.opacity[id],
  );

/** How opaque the map draws an overlay (1 for one always drawn whole). */
export const overlayOpacity = (choices: LayerChoices, id: OverlayId): number =>
  OVERLAY_LAYERS[id].defaultOpacity === null ? 1 : OPACITY_STEP_VALUES[choices.opacity[id]];

/** One raster the map draws: a tile service at an opacity. */
export type RasterDraw = { service: TileServiceId; opacity: number };

/**
 * Every raster the map draws now, bottom first: the basemap's own draws, then each raster
 * overlay in RASTER_DRAW_ORDER, once, whether switched on (at the chosen opacity, which wins) or
 * part of the basemap's preset (Hybrid's). All of it goes under the club's areas, the property
 * line, stands, names and hunters. The app's map style and the web's tiles both draw this list.
 */
export function rasterDraws(choices: LayerChoices): RasterDraw[] {
  const layer = BASEMAP_LAYERS[choices.basemap];
  const overlays = RASTER_DRAW_ORDER.flatMap((id): RasterDraw[] => {
    if (choices.on[id]) return [{ service: id, opacity: overlayOpacity(choices, id) }];
    const preset = layer.adds.find((d) => d.overlay === id);
    return preset ? [{ service: id, opacity: preset.opacity }] : [];
  });
  return [...basemapDraws({ draws: layer.draws, adds: [] }), ...overlays];
}

/**
 * The cached overlays the map draws now (switched on, or in the basemap's preset): a download on
 * the phone saves these with the basemap. Exports are live only and never saved.
 */
export const cachedOverlaysDrawn = (choices: LayerChoices): RasterOverlayId[] =>
  rasterDraws(choices).flatMap(({ service }) =>
    isRasterOverlay(service) && OVERLAY_TILES[service].kind === 'cached' ? [service] : [],
  );

/**
 * At most this many raster overlays are switched on at once (docs/research/map-layers-2026-12-05.md
 * "Performance": panning stays smooth). A basemap preset's own overlays do not count: they are
 * part of the basemap, and one switched on too is drawn once.
 */
export const RASTER_OVERLAY_LIMIT = 4;

/**
 * Turning `id` on would pass the limit: the raster overlays that are on, one of which the hunter
 * picks to turn off first ("Turn one off"). Empty when there is room (or `id` is not a raster).
 * The app and the web pass RASTER_OVERLAY_LIMIT.
 */
export function overlaysToMakeRoom(
  choices: LayerChoices,
  id: OverlayId,
  limit: number,
): RasterOverlayId[] {
  if (!isRasterOverlay(id) || choices.on[id]) return [];
  const on = RASTER_OVERLAY_IDS.filter((r) => choices.on[r]);
  return on.length >= limit ? on : [];
}

/** Makes room: turns `off` off, then `on` on (first in Recent). */
export const swapOverlay = (choices: LayerChoices, off: OverlayId, on: OverlayId): LayerChoices =>
  switchOverlay(switchOverlay(choices, off, false), on, true);

/** The "Turn one off" prompt's words (the app's sheet and the web's dialog). */
export const OVERLAY_LIMIT_PROMPT = {
  title: 'Turn one off',
  body: (label: string) =>
    `Up to ${RASTER_OVERLAY_LIMIT} map overlays show at once, so the map stays quick. Pick one to turn off for ${label}.`,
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
  return {
    basemap: isOneOf(BASEMAP_LAYER_IDS, record.basemap) ? record.basemap : defaults.basemap,
    on: overlayRecord((layer) =>
      typeof on[layer.id] === 'boolean' ? (on[layer.id] as boolean) : defaults.on[layer.id],
    ),
    opacity: overlayRecord((layer) => {
      const step = opacity[layer.id];
      return isOneOf(OPACITY_STEPS, step) ? step : defaults.opacity[layer.id];
    }),
    recent: [...new Set(recent.filter((id): id is OverlayId => isOneOf(OVERLAY_IDS, id)))].slice(
      0,
      RECENT_LIMIT,
    ),
  };
}

/** The layers drawn now: the basemap, then each overlay that is on. */
export const layersOn = (choices: LayerChoices): MapLayer[] => [
  BASEMAP_LAYERS[choices.basemap],
  ...OVERLAY_IDS.filter((id) => choices.on[id]).map((id) => OVERLAY_LAYERS[id]),
];

/** The map's credit line: the credits of the layers that are on, each part once. */
export const layerCredit = (choices: LayerChoices): string =>
  joinCredits(layersOn(choices).map((layer) => layer.credit));

/**
 * The Map data line under the layers (the app's sheet and the web's panel): the short credit of
 * the layers on (`layerCredit`), with a button that shows their full credit (`layerAttribution`)
 * under it, so Hybrid's runs to one line, not nine, until asked for.
 */
export const MAP_DATA_WORDS = {
  label: 'Map data',
  show: 'Show full credits',
  hide: 'Hide full credits',
} as const;

/** The picker's full Map data line: each layer that is on and needs one, its whole credit. */
export const layerAttribution = (choices: LayerChoices): string =>
  [...new Set(layersOn(choices).flatMap((layer) => layer.attribution ?? []))].join(' ');

export type LayerBadge = { label: 'Offline' | 'Needs signal'; tone: 'success' | 'warning' };

export const OFFLINE_BADGE: LayerBadge = { label: 'Offline', tone: 'success' };
export const NEEDS_SIGNAL_BADGE: LayerBadge = { label: 'Needs signal', tone: 'warning' };

/** The row's badge: Offline when it works with no signal here, else Needs signal. */
export function layerBadge(layer: MapLayer, saved: boolean): LayerBadge {
  if (layer.offline === 'on-device') return OFFLINE_BADGE;
  return layer.offline === 'pack' && saved ? OFFLINE_BADGE : NEEDS_SIGNAL_BADGE;
}

/** A row's note on the web for a layer only the app draws (greyed, never hidden). */
export const APP_ONLY_NOTE = 'Available in the app';

/** An overlay's row in the picker. */
export type OverlayRow = {
  layer: OverlayLayer;
  on: boolean;
  badge: LayerBadge;
  /** The opacity control's step while it is on (null: no control, the layer is drawn whole). */
  opacity: OpacityStep | null;
  /** Why it cannot be switched here (the row is greyed and says so), else null. */
  unavailable: string | null;
  /** Its legend, while it is on and has one: the row offers Legend (shows the chip again). */
  legend: LayerLegend | null;
};

export type BasemapRow = { layer: BasemapLayer; selected: boolean; badge: LayerBadge };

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
  /** Overlays this map has nothing for (no club areas drawn): their rows are left out. */
  hidden?: readonly OverlayId[];
  /** What Reset to default goes back to (the club map's Hybrid); the catalog's defaults unless set. */
  defaults?: LayerChoices;
};

/** What the picker shows, from the catalog and the choices: one model for the app and the web. */
export function layerPicker(choices: LayerChoices, options: LayerPickerOptions): LayerPicker {
  const saved = options.saved ?? (() => false);
  const hidden = new Set(options.hidden ?? []);
  const row = (layer: OverlayLayer): OverlayRow => {
    const unavailable = options.surface === 'web' && !layer.web ? APP_ONLY_NOTE : null;
    const on = unavailable === null && choices.on[layer.id];
    return {
      layer,
      on,
      badge: layerBadge(layer, isRasterOverlay(layer.id) && saved(layer.id)),
      opacity: on && layer.defaultOpacity !== null ? choices.opacity[layer.id] : null,
      unavailable,
      legend: on ? layer.legend : null,
    };
  };
  const rows = OVERLAY_IDS.filter((id) => !hidden.has(id)).map((id) => row(OVERLAY_LAYERS[id]));
  return {
    basemaps: BASEMAP_LAYER_IDS.map((id) => {
      const layer = BASEMAP_LAYERS[id];
      return {
        layer,
        selected: choices.basemap === id,
        // Offline once everything it saves with a download is saved (Hybrid: its hillshade too).
        badge: layerBadge(layer, savedServices(layer).every(saved)),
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

/** What a layer saves on the phone with a download: a basemap's cached services, a cached overlay. */
export function savedServices(layer: MapLayer): TileServiceId[] {
  const services =
    layer.kind === 'basemap' ? basemapServices(layer) : isRasterOverlay(layer.id) ? [layer.id] : [];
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
    return choices.on[id] && layer.legend && !hidden.includes(id)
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
): OverlayId[] => hidden.filter((id) => choices.on[id]);

/**
 * Every origin the catalog's tiles come from: the web admin's Content-Security-Policy allows
 * exactly these in img-src (infra/src/security-headers.ts), so a new layer's host is allowed by
 * adding the layer, never by hand.
 */
export const MAP_TILE_ORIGINS: readonly string[] = [
  ...new Set(
    MAP_LAYERS.flatMap((layer) =>
      layer.kind === 'basemap'
        ? basemapServices(layer)
        : isRasterOverlay(layer.id)
          ? [layer.id]
          : [],
    ).map((id) => new URL(TILE_SERVICES[id].tileUrl.replace(/[{}]/g, '')).origin),
  ),
];
