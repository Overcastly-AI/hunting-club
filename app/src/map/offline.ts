import {
  OfflineManager,
  type OfflinePack,
  type OfflinePackStatus,
} from '@maplibre/maplibre-react-native';

import {
  TILE_SERVICES,
  serviceStyle,
  tileServiceBySource,
  type TileServiceId,
} from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';
import { writeDocument } from '../storage/documents';
import {
  deleteMapPack,
  insertMapPack,
  listMapPacks,
  updateMapPackProgress,
  type MapPack,
  type MapPackProgress,
} from './mapPacks';
import { DOWNLOAD_LIMITS, downloadServices, type Bounds, type DetailLevel } from './tiles';

/**
 * Offline map downloads with MapLibre's offline pack manager. Tiles come
 * straight from their hosts (USGS, AWS Terrain Tiles, OpenFreeMap); nothing goes
 * through our backend.
 *
 * MapLibre's offline packs need a style URL, so each service's style (shared
 * `serviceStyle`: the aerial, the elevation, or the vector paper with its glyphs)
 * is written to the app's documents folder and referenced by file:// URL. The
 * live map's style uses the same tile URLs, so it hits the downloaded tiles.
 */
const STYLE_FOLDER = 'map-styles';

let configured = false;
function configure() {
  if (configured) return;
  OfflineManager.setTileCountLimit(DOWNLOAD_LIMITS.maxTiles);
  configured = true;
}

function offlineStyleUrl(service: TileServiceId): Promise<string> {
  return writeDocument(
    STYLE_FOLDER,
    `${TILE_SERVICES[service].source}.json`,
    JSON.stringify(serviceStyle(service)),
  );
}

export type DownloadProgress = {
  packId: string;
  service: TileServiceId;
  percentage: number;
  done: boolean;
  failed: boolean;
};

const FAILED: MapPackProgress = {
  status: 'failed',
  sizeBytes: null,
  tileCount: null,
  downloadedAt: null,
};

function progressFromStatus(status: OfflinePackStatus): MapPackProgress {
  const complete = status.state === 'complete';
  return {
    status: complete ? 'complete' : 'downloading',
    sizeBytes: status.completedResourceSize,
    tileCount: status.completedTileCount,
    downloadedAt: complete ? Date.now() : null,
  };
}

/**
 * Listeners that keep a pack's row up to date. They wait for `ready` (the row
 * being inserted) so an early event can never update a row that isn't there yet.
 */
function watchPack(
  db: SqlDatabase,
  service: TileServiceId,
  ready: Promise<unknown>,
  onProgress?: (progress: DownloadProgress) => void,
) {
  const progress = async (pack: OfflinePack, status: OfflinePackStatus) => {
    await ready;
    const done = status.state === 'complete';
    onProgress?.({ packId: pack.id, service, percentage: status.percentage, done, failed: false });
    if (done) await updateMapPackProgress(db, pack.id, progressFromStatus(status));
  };
  const error = async (pack: OfflinePack) => {
    await ready;
    onProgress?.({ packId: pack.id, service, percentage: 0, done: true, failed: true });
    await updateMapPackProgress(db, pack.id, FAILED);
  };
  return {
    progress: (pack: OfflinePack, status: OfflinePackStatus) => void progress(pack, status),
    error: (pack: OfflinePack) => void error(pack),
  };
}

export type DownloadRequest = {
  name: string;
  bounds: Bounds;
  level: Pick<DetailLevel, 'minZoom' | 'maxZoom'>;
  /** The basemaps' services (the aerial, or the vector paper and its elevation). */
  basemaps: readonly TileServiceId[];
  /**
   * The services the map draws now (shared `savedServicesDrawn`), saved alongside. Exports
   * (public land) and the contours' archive are live only and never saved this way.
   */
  overlays?: readonly TileServiceId[];
};

/** Starts one offline pack per tile service and records each in `map_packs`. */
export async function startDownload(
  db: SqlDatabase,
  request: DownloadRequest,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<string[]> {
  configure();
  const ids: string[] = [];
  for (const service of downloadServices(request)) {
    let markReady: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => (markReady = resolve));
    const listeners = watchPack(db, service, ready, onProgress);
    const pack = await OfflineManager.createPack(
      {
        mapStyle: await offlineStyleUrl(service),
        bounds: request.bounds,
        minZoom: request.level.minZoom,
        maxZoom: request.level.maxZoom,
        metadata: { name: request.name, source: TILE_SERVICES[service].source },
      },
      listeners.progress,
      listeners.error,
    );
    const row: MapPack = {
      id: pack.id,
      name: request.name,
      bounds: request.bounds,
      minZoom: request.level.minZoom,
      maxZoom: request.level.maxZoom,
      source: TILE_SERVICES[service].source,
      sizeBytes: null,
      tileCount: null,
      status: 'downloading',
      createdAt: Date.now(),
      downloadedAt: null,
    };
    await insertMapPack(db, row);
    markReady();
    ids.push(pack.id);
  }
  return ids;
}

/** Removes the downloaded tiles and the row. */
export async function deleteDownload(db: SqlDatabase, packId: string): Promise<void> {
  try {
    await OfflineManager.deletePack(packId);
  } catch {
    // Already gone from MapLibre's store; still remove our row.
  }
  await deleteMapPack(db, packId);
}

/**
 * After a restart, picks up downloads that were still running: finished ones
 * are marked complete, unfinished ones resume, and ones MapLibre no longer
 * knows about are marked failed.
 */
export async function resumeDownloads(
  db: SqlDatabase,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<void> {
  configure();
  const downloading = (await listMapPacks(db)).filter((pack) => pack.status === 'downloading');
  for (const row of downloading) {
    const service = tileServiceBySource(row.source)?.id;
    let pack: OfflinePack;
    try {
      pack = await OfflineManager.getPack(row.id);
    } catch {
      await updateMapPackProgress(db, row.id, FAILED);
      continue;
    }
    const status = await pack.status();
    if (status.state === 'complete' || !service) {
      await updateMapPackProgress(db, row.id, progressFromStatus(status));
      continue;
    }
    const listeners = watchPack(db, service, Promise.resolve(), onProgress);
    await OfflineManager.addListener(row.id, listeners.progress, listeners.error);
    await pack.resume();
  }
}
