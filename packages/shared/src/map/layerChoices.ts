// A viewer's layer choices (mapLayers.ts): the defaults, map styles, overlays on and off with
// their opacity and limit, what gets drawn, and parsing saved choices.

import { basemapPalettes, type BasemapStyleId, type ThemeName } from '@huntclub/design/basemaps';
import { TILE_SERVICES, type TileServiceId } from '../tiles/maps';
import {
  BASEMAP_LAYER_IDS,
  DEFAULT_MAP_STYLE_CHOICE,
  isOneOf,
  parseMapStyleChoice,
  type BasemapBase,
  type BasemapLayerId,
  type MapStyleChoice,
} from './mapStyleChoice';

import {
  DRAWN_OVERLAY_IDS,
  type DrawnOverlayId,
  type MapLayer,
  OPACITY_STEPS,
  OPACITY_STEP_VALUES,
  OVERLAY_IDS,
  type OpacityStep,
  type OverlayId,
  type OverlayLayer,
  isDrawnOverlay,
  partService,
} from './mapLayerTypes';
import { OVERLAY_LAYERS } from './mapLayerCatalog';
import { BASEMAP_LAYERS } from './basemapLayers';

/** What a hunter chose in the picker, remembered per device. */
export type LayerChoices = MapStyleChoice & {
  on: Readonly<Record<OverlayId, boolean>>;
  opacity: Readonly<Record<OverlayId, OpacityStep>>;
  /**
   * The basemap presets' overlays the hunter switched off (Hybrid with no roads): kept across
   * basemaps, so roads turned off stay off on Topo too. Empty by default, and in a record stored
   * before it existed, so the presets draw whole.
   */
  presetOff: readonly DrawnOverlayId[];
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
  ...DEFAULT_MAP_STYLE_CHOICE,
  on: overlayRecord((layer) => layer.defaultOn),
  opacity: overlayRecord((layer) => layer.defaultOpacity ?? 'full'),
  presetOff: [],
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
    ...parseMapStyleChoice(record, defaults),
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
