// The layer picker model (mapLayers.ts): attribution, Offline and Needs signal badges, the
// picker's rows and groups, pack size per square mile and each layer's About lines.

import {
  DOWNLOAD_LIMITS,
  estimatePack,
  formatBytes,
  TILE_SERVICES,
  type TileService,
  type TileServiceId,
} from '../tiles/maps';

import {
  type LayerChoices,
  MAP_STYLES,
  type MapStyleEntry,
  isDefaultLayerChoices,
  isMapStyleChosen,
  isOverlayOn,
  layersOn,
} from './layerChoices';
import {
  type BasemapLayer,
  type LayerLegend,
  MAP_LAYER_GROUPS,
  MAP_LAYER_GROUP_LABELS,
  type MapLayer,
  type MapLayerGroup,
  OVERLAY_IDS,
  OVERLAY_SERVICES,
  type OpacityStep,
  type OverlayId,
  type OverlayLayer,
  basemapServices,
  isDrawnOverlay,
} from './mapLayerTypes';
import { OVERLAY_LAYERS } from './mapLayerCatalog';
import { BASEMAP_LAYERS } from './basemapLayers';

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
 * phone, or saved there: a downloaded area, or for the contours and public land a club map pack's
 * extract). A layer that must be fetched says Needs signal only while the phone has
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
  if (layer.offline === 'on-device' || saved) return OFFLINE_BADGE;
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
  /**
   * Whether a tile service works offline here: saved on the phone (a downloaded area, the club's
   * pack) or, for a hosted archive, a club pack's extract of it.
   */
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
      : layer.offline === 'club-pack'
        ? 'Where the club map is saved on the phone. Elsewhere it needs signal.'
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
