import type { LatLon } from '@huntclub/mesh';
import {
  baseService,
  TILE_SERVICES,
  type ArchiveServiceId,
  type BasemapLayerId,
} from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';
import type { Bounds } from './tiles';

export const MAP_PACK_STATUSES = ['downloading', 'complete', 'failed'] as const;
export type MapPackStatus = (typeof MAP_PACK_STATUSES)[number];

/** A downloaded (or downloading) map area, from the `map_packs` table. */
export type MapPack = {
  /** The MapLibre offline pack ID. */
  id: string;
  name: string;
  bounds: Bounds;
  minZoom: number;
  maxZoom: number;
  /** Basemap source, for example "usgs-topo". */
  source: string;
  sizeBytes: number | null;
  tileCount: number | null;
  status: MapPackStatus;
  createdAt: number;
  downloadedAt: number | null;
};

type MapPackRow = {
  id: string;
  name: string;
  bounds: string;
  min_zoom: number;
  max_zoom: number;
  source: string;
  size_bytes: number | null;
  tile_count: number | null;
  status: MapPackStatus;
  created_at: number;
  downloaded_at: number | null;
};

function fromRow(row: MapPackRow): MapPack {
  return {
    id: row.id,
    name: row.name,
    bounds: JSON.parse(row.bounds) as Bounds,
    minZoom: row.min_zoom,
    maxZoom: row.max_zoom,
    source: row.source,
    sizeBytes: row.size_bytes,
    tileCount: row.tile_count,
    status: row.status,
    createdAt: row.created_at,
    downloadedAt: row.downloaded_at,
  };
}

export async function insertMapPack(db: SqlDatabase, pack: MapPack): Promise<void> {
  await db.runAsync(
    `INSERT INTO map_packs
       (id, name, bounds, min_zoom, max_zoom, source, size_bytes, tile_count, status, created_at, downloaded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    pack.id,
    pack.name,
    JSON.stringify(pack.bounds),
    pack.minZoom,
    pack.maxZoom,
    pack.source,
    pack.sizeBytes,
    pack.tileCount,
    pack.status,
    pack.createdAt,
    pack.downloadedAt,
  );
}

export type MapPackProgress = Pick<MapPack, 'status' | 'sizeBytes' | 'tileCount' | 'downloadedAt'>;

export async function updateMapPackProgress(
  db: SqlDatabase,
  id: string,
  progress: MapPackProgress,
): Promise<void> {
  await db.runAsync(
    `UPDATE map_packs SET status = ?, size_bytes = ?, tile_count = ?, downloaded_at = ? WHERE id = ?`,
    progress.status,
    progress.sizeBytes,
    progress.tileCount,
    progress.downloadedAt,
    id,
  );
}

/** Newest first. */
export async function listMapPacks(db: SqlDatabase): Promise<MapPack[]> {
  const rows = await db.getAllAsync<MapPackRow>(
    `SELECT id, name, bounds, min_zoom, max_zoom, source, size_bytes, tile_count, status, created_at, downloaded_at
     FROM map_packs ORDER BY created_at DESC, id`,
  );
  return rows.map(fromRow);
}

export async function deleteMapPack(db: SqlDatabase, id: string): Promise<void> {
  await db.runAsync(`DELETE FROM map_packs WHERE id = ?`, id);
}

/**
 * What a saved map needs for the no-signal rule: its tiles' source and its box (the club's too,
 * with the hosted archives it carries extracts of).
 */
type SavedArea = Pick<MapPack, 'source' | 'bounds'> & {
  status?: MapPackStatus;
  extracts?: readonly ArchiveServiceId[];
};

/** Whether a saved map draws `source`: its own tiles, or an extract it carries (a club pack's). */
const draws = (area: SavedArea, source: string) =>
  area.source === source || (area.extracts ?? []).some((id) => TILE_SERVICES[id].source === source);

/**
 * The one rule for what works with no signal on this phone: the boxes saved here that draw
 * `source` (a basemap's or a cached overlay's tiles, or one of our hosted archives), each finished
 * downloaded area of it and the club's map packs of it or with an extract of it (one per
 * property). A download still running or failed never counts.
 */
export function savedAreasOf(
  source: string,
  packs: readonly SavedArea[],
  clubPacks: readonly SavedArea[] = [],
): Bounds[] {
  return [...clubPacks, ...packs]
    .filter((pack) => draws(pack, source))
    .filter((pack) => pack.status === undefined || pack.status === 'complete')
    .map((pack) => pack.bounds);
}

/** Whether a point is inside a box (its edges count). */
export const boundsContain = ([west, south, east, north]: Bounds, at: LatLon): boolean =>
  at.lon >= west && at.lon <= east && at.lat >= south && at.lat <= north;

/** Below this zoom the map shows too much ground for "this area" to mean anything. */
export const NOT_SAVED_MIN_ZOOM = 12;

/**
 * Whether the map should say the area on screen is not saved for no-signal use: zoomed in to an
 * area (NOT_SAVED_MIN_ZOOM and up) whose middle no saved map of the basemap covers.
 */
export const viewNotSaved = (
  view: { center: LatLon; zoom: number },
  saved: readonly Bounds[],
): boolean =>
  view.zoom >= NOT_SAVED_MIN_ZOOM && !saved.some((bounds) => boundsContain(bounds, view.center));

/**
 * The area on screen isn't saved for no-signal use on this basemap (the shared rule Layers'
 * Offline badges read): the club's packs are the ones drawn for it (clubPacksFor), and they
 * cover it offline too.
 */
export const basemapNotSaved = (
  view: Parameters<typeof viewNotSaved>[0],
  basemap: BasemapLayerId,
  packs: readonly SavedArea[],
  clubPacks: readonly SavedArea[],
) => viewNotSaved(view, savedAreasOf(TILE_SERVICES[baseService(basemap)].source, packs, clubPacks));
