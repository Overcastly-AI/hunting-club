// The map layer catalog (docs/research/map-layers-2026-12-05.md "Layer picker spec"): every
// layer the app's Layers sheet and the web's Layers panel offer, in one list, and the one picker
// model both render from. No layer exists outside MAP_LAYERS. The tiles themselves come from
// BASEMAPS (maps.ts), which the club map-pack builder also reads.

import type { StandTypeIconName } from './enums';
import { BASEMAPS, DOWNLOAD_LIMITS, estimatePack, formatBytes, type BasemapId } from './maps';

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

export const BASEMAP_LAYER_IDS = ['aerial', 'topo', 'hybrid'] as const;
export type BasemapLayerId = (typeof BASEMAP_LAYER_IDS)[number];

export type BasemapLayer = LayerCommon & {
  kind: 'basemap';
  id: BasemapLayerId;
  /** The USGS basemaps it draws, bottom first: a preset of sources, never a source of its own. */
  draws: readonly [BasemapDraw, ...BasemapDraw[]];
};

export const OVERLAY_IDS = ['stands', 'areas', 'hunters', 'scent'] as const;
export type OverlayId = (typeof OVERLAY_IDS)[number];

/**
 * An overlay row's icon, by Lucide name (the stands' is the shared ladder-stand glyph); the app
 * and the web each map the names to their own Lucide components, as they do stand icons.
 */
export type OverlayIconName = StandTypeIconName | 'Pentagon' | 'Users' | 'Wind';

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
};

export type MapLayer = BasemapLayer | OverlayLayer;

/** Hybrid draws the topo map over the aerial at this opacity. */
const HYBRID_TOPO_OPACITY = 0.45;

const USGS_SOURCE = 'USGS The National Map';
const USGS_INFO_SOURCE = 'U.S. Geological Survey, The National Map (public domain)';
const CLUB_SOURCE = 'Your club';

const basemapCredit = (draws: readonly BasemapDraw[]) =>
  joinCredits(draws.map((d) => BASEMAPS[d.basemap].credit));
const basemapAttribution = (draws: readonly BasemapDraw[]) =>
  [...new Set(draws.map((d) => BASEMAPS[d.basemap].attribution))].join(' ');

function basemapLayer(
  id: BasemapLayerId,
  label: string,
  draws: BasemapLayer['draws'],
  rest: Pick<LayerCommon, 'info' | 'vintage'>,
): BasemapLayer {
  return {
    kind: 'basemap',
    id,
    group: 'basemap',
    label,
    sourceLine: USGS_SOURCE,
    offline: 'pack',
    plan: 'free',
    credit: basemapCredit(draws),
    attribution: basemapAttribution(draws),
    web: true,
    draws,
    ...rest,
  };
}

/** The basemaps, one picked at a time. */
export const BASEMAP_LAYERS: Record<BasemapLayerId, BasemapLayer> = {
  aerial: basemapLayer('aerial', BASEMAPS.aerial.label, [{ basemap: 'aerial', opacity: 1 }], {
    info: {
      shows: 'Photos taken from the air: timber, fields, water, roads and buildings.',
      why: 'Find edges, openings and funnels, and see the ground as it looks from a stand.',
      source: USGS_INFO_SOURCE,
      accuracy: 'About 2.4 m per pixel at the closest zoom. Closer in, the photo is enlarged.',
    },
    vintage: 'USDA NAIP photos, refreshed by state every 2 to 3 years',
  }),
  topo: basemapLayer('topo', BASEMAPS.topo.label, [{ basemap: 'topo', opacity: 1 }], {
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
    [
      { basemap: 'aerial', opacity: 1 },
      { basemap: 'topo', opacity: HYBRID_TOPO_OPACITY },
    ],
    {
      info: {
        shows: 'The aerial photos with the topo map drawn faintly over them.',
        why: 'See cover and terrain together: where the timber meets the ridge.',
        source: USGS_INFO_SOURCE,
        accuracy: 'As Aerial and Topo. It is made on the phone from the two, not a third download.',
      },
      vintage: 'As Aerial and Topo',
    },
  ),
};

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
  },
};

const byGroup = (a: MapLayer, b: MapLayer) =>
  MAP_LAYER_GROUPS.indexOf(a.group) - MAP_LAYER_GROUPS.indexOf(b.group);

/** Every layer, in the picker's group order. */
export const MAP_LAYERS: readonly MapLayer[] = [
  ...Object.values(BASEMAP_LAYERS),
  ...Object.values(OVERLAY_LAYERS),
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

/** Reset to default: the catalog's basemap, switches and opacity. Recent is history and stays. */
export const resetLayerChoices = (choices: LayerChoices): LayerChoices => ({
  ...DEFAULT_LAYER_CHOICES,
  recent: choices.recent,
});

/** Whether the choices are the defaults (Reset has nothing to do). */
export const isDefaultLayerChoices = (choices: LayerChoices): boolean =>
  choices.basemap === DEFAULT_LAYER_CHOICES.basemap &&
  OVERLAY_IDS.every(
    (id) =>
      choices.on[id] === DEFAULT_LAYER_CHOICES.on[id] &&
      choices.opacity[id] === DEFAULT_LAYER_CHOICES.opacity[id],
  );

/** How opaque the map draws an overlay (1 for one always drawn whole). */
export const overlayOpacity = (choices: LayerChoices, id: OverlayId): number =>
  OVERLAY_LAYERS[id].defaultOpacity === null ? 1 : OPACITY_STEP_VALUES[choices.opacity[id]];

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value);

/**
 * Stored choices read back (the phone's database, the browser's localStorage): anything missing,
 * unknown or malformed falls back to the default, so an old or damaged record never breaks the map.
 */
export function parseLayerChoices(raw: unknown): LayerChoices {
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
    basemap: isOneOf(BASEMAP_LAYER_IDS, record.basemap)
      ? record.basemap
      : DEFAULT_LAYER_CHOICES.basemap,
    on: overlayRecord((layer) =>
      typeof on[layer.id] === 'boolean' ? (on[layer.id] as boolean) : layer.defaultOn,
    ),
    opacity: overlayRecord((layer) => {
      const step = opacity[layer.id];
      return isOneOf(OPACITY_STEPS, step) ? step : DEFAULT_LAYER_CHOICES.opacity[layer.id];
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
  /** Whether a basemap works offline here (saved on the phone, or the club's pack). */
  saved?: (basemap: BasemapId) => boolean;
  /** Overlays this map has nothing for (no club areas drawn): their rows are left out. */
  hidden?: readonly OverlayId[];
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
      badge: layerBadge(layer, false),
      opacity: on && layer.defaultOpacity !== null ? choices.opacity[layer.id] : null,
      unavailable,
    };
  };
  const rows = OVERLAY_IDS.filter((id) => !hidden.has(id)).map((id) => row(OVERLAY_LAYERS[id]));
  return {
    basemaps: BASEMAP_LAYER_IDS.map((id) => {
      const layer = BASEMAP_LAYERS[id];
      return {
        layer,
        selected: choices.basemap === id,
        badge: layerBadge(
          layer,
          layer.draws.every((d) => saved(d.basemap)),
        ),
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
    canReset: !isDefaultLayerChoices(choices),
  };
}

/** A square mile (640 acres) at mid-US latitude, for the Info sheet's download size. */
const SQUARE_MILE_DEGREES = { lat: 40, lon: -95, side: 1609.344 / 111_320 } as const;

/** About how much a square mile of a basemap takes saved on the phone, every zoom. */
export function basemapBytesPerSquareMile(layer: BasemapLayer): number {
  const { lat, lon, side } = SQUARE_MILE_DEGREES;
  const wide = side / Math.cos((lat * Math.PI) / 180);
  const bounds = [lon, lat, lon + wide, lat + side] as const;
  return layer.draws.reduce(
    (sum, d) =>
      sum + estimatePack(bounds, DOWNLOAD_LIMITS.minZoom, DOWNLOAD_LIMITS.maxZoom, d.basemap).bytes,
    0,
  );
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
        : layer.kind === 'basemap'
          ? `Yes, once saved on the phone: about ${formatBytes(basemapBytesPerSquareMile(layer))} per square mile (640 acres).`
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
