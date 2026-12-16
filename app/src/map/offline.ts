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

import { recordCaught } from '../crash/recordCaught';
import type { SqlDatabase } from '../db/types';
import { ensureRoomFor } from '../storage/diskSpace';
import { writeDocument } from '../storage/documents';
import {
  deleteMapPack,
  insertMapPack,
  listMapPacks,
  updateMapPackProgress,
  type MapPack,
  type MapPackProgress,
} from './mapPacks';
import {
  DOWNLOAD_LIMITS,
  downloadServices,
  estimateForLayers,
  type Bounds,
  type DetailLevel,
} from './tiles';

/**
 * Offline map downloads with MapLibre's offline pack manager. Tiles come
 * straight from their hosts (USGS, AWS Terrain Tiles, OpenFreeMap); nothing goes
 * through our backend.
 *
 * MapLibre's offline packs need a style URL, so each service's style (shared
 * `serviceStyle`: the aerial, the elevation, or the vector paper with its glyphs)
 * is written to the app's documents folder and referenced by file:// URL. The
 * live map's style uses the same tile URLs, so it hits the downloaded tiles.
 *
 * A pack keeps that URL for good, and iOS moves the app's folders when the app is updated, so
 * each pack records the URL it was made with (`style` in its metadata): one made anywhere else
 * cannot resume and is started afresh by Retry.
 */
const STYLE_FOLDER = 'map-styles';

let configured = false;
function configure() {
  if (configured) return;
  OfflineManager.setTileCountLimit(DOWNLOAD_LIMITS.maxTiles);
  configured = true;
}

/** Writes the service's style where this run of the app keeps it; resolves with its URL. */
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
 * An error event is recoverable while the pack is still active (MapLibre keeps trying a tile host
 * that dropped, as when signal comes and goes): only a pack that stopped is marked failed, to be
 * resumed at the next start or with Retry (`onStopped` hears of it first).
 */
function watchPack(
  db: SqlDatabase,
  service: TileServiceId,
  ready: Promise<unknown>,
  onProgress?: (progress: DownloadProgress) => void,
  onStopped?: () => void,
) {
  const progress = async (pack: OfflinePack, status: OfflinePackStatus) => {
    await ready;
    const done = status.state === 'complete';
    onProgress?.({ packId: pack.id, service, percentage: status.percentage, done, failed: false });
    if (done) await updateMapPackProgress(db, pack.id, progressFromStatus(status));
  };
  const error = async (pack: OfflinePack) => {
    await ready;
    const status = await pack.status().catch(() => null);
    if (status?.state === 'active') return;
    onStopped?.();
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
   * The services the map draws now (shared `savedServicesDrawn`), saved alongside. Our archives
   * (the contours, public land) are live only and never saved this way.
   */
  overlays?: readonly TileServiceId[];
};

/** Starts one service's offline pack and records it in `map_packs`; resolves with its id. */
async function startPack(
  db: SqlDatabase,
  area: Pick<MapPack, 'name' | 'bounds' | 'minZoom' | 'maxZoom'>,
  service: TileServiceId,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<string> {
  let markReady: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => (markReady = resolve));
  const listeners = watchPack(db, service, ready, onProgress);
  const style = await offlineStyleUrl(service);
  const pack = await OfflineManager.createPack(
    {
      mapStyle: style,
      bounds: area.bounds,
      minZoom: area.minZoom,
      maxZoom: area.maxZoom,
      metadata: { name: area.name, source: TILE_SERVICES[service].source, style },
    },
    listeners.progress,
    listeners.error,
  );
  await insertMapPack(db, {
    ...area,
    id: pack.id,
    source: TILE_SERVICES[service].source,
    sizeBytes: null,
    tileCount: null,
    status: 'downloading',
    createdAt: Date.now(),
    downloadedAt: null,
  });
  markReady();
  return pack.id;
}

/**
 * Starts one offline pack per tile service and records each in `map_packs`. Refused
 * (NotEnoughSpaceError) unless the phone has room for the estimate and the margin.
 */
export async function startDownload(
  db: SqlDatabase,
  request: DownloadRequest,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<string[]> {
  configure();
  const services = downloadServices(request);
  ensureRoomFor(estimateForLayers(request.bounds, request.level, services).bytes);
  const area = {
    name: request.name,
    bounds: request.bounds,
    minZoom: request.level.minZoom,
    maxZoom: request.level.maxZoom,
  };
  const ids: string[] = [];
  for (const service of services) {
    ids.push(await startPack(db, area, service, onProgress));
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
 * Packs whose resumed download stopped with an error in this run of the app. Resuming them again
 * would only stop again (most often a style file that is no longer where the pack looks), so
 * Retry starts them afresh.
 */
const stoppedAfterResume = new Set<string>();

/**
 * Picks up one unfinished download (`getPack`, then `resume`), its style file rewritten first;
 * finished ones are marked complete. Resolves false, marked failed, for one that cannot resume:
 * MapLibre no longer knows it, its service is one this build has dropped, it was made with a style
 * URL other than this run's (iOS moved the app on an update; a pack from before `style` was kept,
 * whose vectors were saved under a weekly build's tiles), or its last resume stopped with an error.
 */
async function resumePack(
  db: SqlDatabase,
  row: MapPack,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<boolean> {
  const service = tileServiceBySource(row.source)?.id;
  const pack = await OfflineManager.getPack(row.id).catch(() => null);
  const style = service ? await offlineStyleUrl(service) : null;
  if (!pack || !service || pack.metadata.style !== style || stoppedAfterResume.has(row.id)) {
    await updateMapPackProgress(db, row.id, FAILED);
    return false;
  }
  const status = await pack.status();
  if (status.state === 'complete') {
    await updateMapPackProgress(db, row.id, progressFromStatus(status));
    return true;
  }
  const listeners = watchPack(db, service, Promise.resolve(), onProgress, () =>
    stoppedAfterResume.add(row.id),
  );
  await OfflineManager.addListener(row.id, listeners.progress, listeners.error);
  await updateMapPackProgress(db, row.id, progressFromStatus(status));
  await pack.resume();
  return true;
}

/**
 * resumePack for one pack, never rejecting: a pack MapLibre refuses (its status, listener or
 * resume) is marked failed and resolves false, so the next one is still picked up.
 */
async function tryResumePack(
  db: SqlDatabase,
  row: MapPack,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<boolean> {
  try {
    return await resumePack(db, row, onProgress);
  } catch (error) {
    recordCaught(error);
    await updateMapPackProgress(db, row.id, FAILED).catch(recordCaught);
    return false;
  }
}

/**
 * After a restart, picks up downloads that did not finish: still running when the app stopped,
 * or failed (signal lost) since. Each resumes where it stopped (resumePack), each on its own: one
 * that fails is marked failed and the rest still resume.
 */
export async function resumeDownloads(
  db: SqlDatabase,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<void> {
  configure();
  const unfinished = (await listMapPacks(db)).filter((pack) => pack.status !== 'complete');
  for (const row of unfinished) await tryResumePack(db, row, onProgress);
}

/**
 * Retry on a failed download: resumes it where it stopped; one that cannot resume (tryResumePack)
 * is started again under a new id, the same area, detail and layer, with room for it checked first.
 */
export async function retryDownload(
  db: SqlDatabase,
  packId: string,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<void> {
  configure();
  const row = (await listMapPacks(db)).find((pack) => pack.id === packId);
  if (!row || (await tryResumePack(db, row, onProgress))) return;
  const service = tileServiceBySource(row.source)?.id;
  if (!service) return;
  ensureRoomFor(estimateForLayers(row.bounds, row, [service]).bytes);
  await startPack(db, row, service, onProgress);
  await deleteDownload(db, row.id);
}
