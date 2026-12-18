// Club map packs and downloads (maps.ts): download limits, the pack's storage keys and URL, the
// builder's fetch policy and limits, and size estimates.

import { webOrigin, type WEB_DOMAINS } from '../app';

import {
  type BasemapId,
  TILE_SERVICES,
  TILE_ZOOM_OFFSET,
  type TileServiceId,
  USGS_MAX_TILE_ZOOM,
} from './tileServices';
import { type Bounds, countTiles } from './tileMath';
import { polygonBounds } from '../map/mapShapes';

/**
 * Download limits for one layer, a basemap or a cached overlay (phone downloads and club packs alike).
 * USGS publishes no bulk-download policy, so we stay modest: a hunting property,
 * not a state. Map zoom 15 reaches the deepest cached USGS level (16).
 */
export const DOWNLOAD_LIMITS = {
  minZoom: 8,
  maxZoom: USGS_MAX_TILE_ZOOM - TILE_ZOOM_OFFSET,
  maxTiles: 6_000,
  maxBytes: 150 * 1024 * 1024,
} as const;

/** S3 key prefix (and CloudFront path) of club map packs. Never pruned by web deploys. */
export const MAP_PACKS_PREFIX = 'packs/';

/**
 * How a map pack archive is stored: its media type, and cached for a year (every pack has its
 * own id, so an archive never changes under its key). The builder Lambda and the sample pack's
 * deploy both write packs this way.
 */
export const MAP_PACK_OBJECT = {
  contentType: 'application/vnd.pmtiles',
  cacheControl: 'public, max-age=31536000, immutable',
} as const;

/** Every file of a club's map packs: `packs/<clubId>/`. */
export const clubMapPacksPrefix = (clubId: string): string => `${MAP_PACKS_PREFIX}${clubId}/`;

/**
 * Every file of one club map pack, its archive (mapPackKey) and its extracts of the hosted
 * archives beside it (hostedArchivePackKey): `packs/<clubId>/<packId>.` (the dot keeps another
 * pack's id that starts with this one out).
 */
export const mapPackFilesPrefix = (clubId: string, packId: string): string =>
  `${clubMapPacksPrefix(clubId)}${packId}.`;

/** Where a club's map pack archive lives: `packs/<clubId>/<packId>.pmtiles`. */
export function mapPackKey(clubId: string, packId: string): string {
  return `${mapPackFilesPrefix(clubId, packId)}pmtiles`;
}

/**
 * A ready club map pack's path on the environment's web domain (CloudFront serves the
 * bucket at its S3 key). The web admin reads it from its own origin with this.
 */
export function mapPackPath(pack: { s3Key: string }): string {
  return `/${pack.s3Key}`;
}

/** Where a phone downloads a ready club map pack: the web domain plus mapPackPath. */
export function mapPackUrl(env: keyof typeof WEB_DOMAINS, pack: { s3Key: string }): string {
  return `${webOrigin(env)}${mapPackPath(pack)}`;
}

/** How politely the map-pack builder fetches USGS tiles (no published bulk policy). */
export const TILE_FETCH_POLICY = {
  /** Requests in flight at once. */
  concurrency: 4,
  /** At most this many requests start per second. */
  perSecond: 8,
  /** Retries for 429, 5xx and network errors, with doubling backoff. */
  retries: 3,
  backoffMs: 500,
} as const;

/** Lambda's maximum run time; the builder uses all of it. */
const BUILD_TIMEOUT_SECONDS = 900;

/** The map-pack builder Lambda's time budget. */
export const MAP_PACK_BUILD = {
  timeoutSeconds: BUILD_TIMEOUT_SECONDS,
  /**
   * Left over after fetching at the full rate: USGS latency, retries and backoff,
   * writing the archive and uploading it. A build that would not fit is refused.
   */
  marginSeconds: 300,
  /** A pending build blocks the next one for this long, even if its Lambda died. */
  lockSeconds: BUILD_TIMEOUT_SECONDS + 60,
} as const;

/**
 * Caps for a club map pack: the phone-download caps, with the tile count derived from
 * the fetch rate and the builder's time budget so every accepted pack can finish.
 */
export const MAP_PACK_LIMITS = {
  ...DOWNLOAD_LIMITS,
  maxTiles: Math.min(
    DOWNLOAD_LIMITS.maxTiles,
    TILE_FETCH_POLICY.perSecond * (MAP_PACK_BUILD.timeoutSeconds - MAP_PACK_BUILD.marginSeconds),
  ),
} as const;

export type DownloadLimits = { readonly maxTiles: number; readonly maxBytes: number };

/** Size check for one layer (a basemap, or a cached overlay) over bounds and a map-zoom range. */
export function estimatePack(
  bounds: Readonly<Bounds>,
  minZoom: number,
  maxZoom: number,
  service: TileServiceId,
  limits: DownloadLimits = DOWNLOAD_LIMITS,
): { tiles: number; bytes: number; overLimit: 'tiles' | 'bytes' | null } {
  const tiles = countTiles(bounds, minZoom, maxZoom, TILE_SERVICES[service]);
  const bytes = tiles * TILE_SERVICES[service].averageTileBytes;
  const overLimit = tiles > limits.maxTiles ? 'tiles' : bytes > limits.maxBytes ? 'bytes' : null;
  return { tiles, bytes, overLimit };
}

/**
 * The size check for a club map pack of a property line, with MAP_PACK_LIMITS: one rule
 * for the API (which refuses over-limit packs) and the web admin (which says so first).
 */
export function estimateClubPack(
  boundary: { coordinates: unknown },
  request: { basemap: BasemapId; minZoom?: number; maxZoom?: number },
): ReturnType<typeof estimatePack> & { bounds: Bounds } {
  const bounds = polygonBounds(boundary);
  const minZoom = request.minZoom ?? MAP_PACK_LIMITS.minZoom;
  const maxZoom = request.maxZoom ?? MAP_PACK_LIMITS.maxZoom;
  return { bounds, ...estimatePack(bounds, minZoom, maxZoom, request.basemap, MAP_PACK_LIMITS) };
}

/** Size such as "12 MB" or "800 KB" (downloads and map packs, app and web admin). */
export function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 10) return `${Math.round(mb)} MB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
