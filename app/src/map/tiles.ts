// Tile maths and download limits live in @huntclub/shared (one source with the club
// map-pack builder); this file adds the app's download choices and wording.
import {
  DOWNLOAD_LIMITS,
  estimatePack,
  TILE_SERVICES,
  type BasemapId,
  type Bounds,
  type RasterOverlayId,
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

/**
 * The tile services a download saves: its basemaps, then the cached overlays among those drawn
 * (shared `cachedOverlaysDrawn`). Exports (contours, roads) are live only and never saved.
 */
export const downloadServices = (request: {
  basemaps: readonly BasemapId[];
  overlays?: readonly RasterOverlayId[];
}): TileServiceId[] => [
  ...request.basemaps,
  ...(request.overlays ?? []).filter((id) => TILE_SERVICES[id].kind === 'cached'),
];
