// Tile maths and download limits live in @huntclub/shared (one source with the club
// map-pack builder); this file adds the app's download choices and wording.
import {
  DOWNLOAD_LIMITS,
  estimatePack,
  TILE_SERVICES,
  type Bounds,
  type TileServiceId,
} from '@huntclub/shared';

export { DOWNLOAD_LIMITS, countTiles, formatBytes, tileXY, type Bounds } from '@huntclub/shared';

export type DetailLevel = { id: string; label: string; minZoom: number; maxZoom: number };

/** Zoom ranges offered when downloading, least to most detail. */
export const DETAIL_LEVELS: readonly DetailLevel[] = [
  { id: 'overview', label: 'Roads and creeks', minZoom: DOWNLOAD_LIMITS.minZoom, maxZoom: 12 },
  { id: 'standard', label: 'Trails and clearings', minZoom: DOWNLOAD_LIMITS.minZoom, maxZoom: 14 },
  {
    id: 'full',
    label: 'Most detail',
    minZoom: DOWNLOAD_LIMITS.minZoom,
    maxZoom: DOWNLOAD_LIMITS.maxZoom,
  },
];

export type DownloadEstimate = ReturnType<typeof estimatePack>;

/** Size estimate for downloading one layer, a basemap or a cached overlay (the shared rule club packs use too). */
export function estimateDownload(
  bounds: Bounds,
  level: Pick<DetailLevel, 'minZoom' | 'maxZoom'>,
  service: TileServiceId,
): DownloadEstimate {
  return estimatePack(bounds, level.minZoom, level.maxZoom, service);
}

/** Total estimate for one detail level across the chosen layers (basemaps and cached overlays). */
export function estimateForLayers(
  bounds: Bounds,
  level: Pick<DetailLevel, 'minZoom' | 'maxZoom'>,
  services: readonly TileServiceId[],
): { bytes: number; tooBig: boolean } {
  const estimates = services.map((service) => estimateDownload(bounds, level, service));
  return {
    bytes: estimates.reduce((sum, e) => sum + e.bytes, 0),
    tooBig: estimates.some((e) => e.overLimit !== null),
  };
}

/**
 * The tile services a download saves, each once: its basemaps' (the aerial, or the vector paper and
 * its elevation), then the cached ones among those drawn (shared `savedServicesDrawn`). Our
 * archives (the contours, public land) are live only and never saved this way.
 */
export const downloadServices = (request: {
  basemaps: readonly TileServiceId[];
  overlays?: readonly TileServiceId[];
}): TileServiceId[] => [
  ...new Set([
    ...request.basemaps,
    ...(request.overlays ?? []).filter((id) => TILE_SERVICES[id].kind === 'cached'),
  ]),
];
