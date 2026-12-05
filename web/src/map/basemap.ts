// What the club plan is drawn on. Two sources, one picture type:
// - Live USGS tiles (liveTiles): the shared TILE_SERVICES templates of the basemap and the raster
//   overlays on (contours and roads are exports of each tile's box), shown as plain images, so
//   the CSP allows only the catalog's tile origins in img-src (never connect-src). They need a
//   connection; offline they simply do not show.
// - The club's own map pack (loadBasemap): a PMTiles archive the map-pack builder wrote to the
//   web bucket (packs/<clubId>/<packId>.pmtiles), so CloudFront serves it from the admin's own
//   origin: same-origin range requests (connect-src 'self'), each tile shown as a data: image.
//   It is read once, so it still shows when the live tiles cannot load.
// With neither, the plan is drawn on its plain ground.
import {
  fetchRangeReader,
  openPmtiles,
  type Gunzip,
  type PmtilesHeader,
  type RangeReader,
  TILE_TYPE,
} from '@huntclub/pmtiles/reader';

import {
  baseOf,
  basemapBySource,
  CLUB_MAP_LAYER_CHOICES,
  DEFAULT_BASEMAP_LAYER,
  mapPackPath,
  parseLayerChoices,
  rangeTileCount,
  rasterDraws,
  TILE_SERVICES,
  tileBounds,
  tileRangeAt,
  tileUrl,
  type BasemapId,
  type Bounds,
  type LayerChoices,
  type MapPack,
  type RasterDraw,
  type TileService,
  type TileServiceId,
} from '@huntclub/shared';
import { useEffect, useState } from 'react';
import type { Projection } from './plan';

/** The basemap a club map's pack is chosen for when none is picked: the default layer's base. */
export const CLUB_MAP_BASEMAP: BasemapId = baseOf(DEFAULT_BASEMAP_LAYER);

/**
 * Where this browser remembers the map layer choices (shared LayerChoices as JSON: the basemap,
 * each overlay's switch and opacity, Recent), per browser and never sent.
 */
export const LAYERS_STORAGE_KEY = 'hcm-layers';

/** Where this browser kept only the basemap before `hcm-layers`; read once, then removed. */
export const LEGACY_BASEMAP_KEY = 'hcm-basemap';

/**
 * The layer choices this browser made last, else the club map's defaults (CLUB_MAP_LAYER_CHOICES:
 * Hybrid, so towns, roads and county lines show to find the land by; also when storage is blocked).
 * A browser with only the old `hcm-basemap` keeps that basemap: it moves into `hcm-layers`.
 */
export function storedLayerChoices(): LayerChoices {
  try {
    const stored = localStorage.getItem(LAYERS_STORAGE_KEY);
    if (stored !== null) return parseLayerChoices(JSON.parse(stored), CLUB_MAP_LAYER_CHOICES);
    const legacy = localStorage.getItem(LEGACY_BASEMAP_KEY);
    if (legacy === null) return CLUB_MAP_LAYER_CHOICES;
    const choices = parseLayerChoices({ basemap: legacy }, CLUB_MAP_LAYER_CHOICES);
    storeLayerChoices(choices);
    localStorage.removeItem(LEGACY_BASEMAP_KEY);
    return choices;
  } catch {
    return CLUB_MAP_LAYER_CHOICES;
  }
}

/** Remembers the choices for the next visit; a browser that refuses storage just forgets. */
export function storeLayerChoices(choices: LayerChoices): void {
  try {
    localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(choices));
  } catch {
    // Private mode or blocked storage: the choices last for this visit only.
  }
}

/** At most this many tiles under the plan: enough for a square mile at the deepest level. */
export const BASEMAP_MAX_TILES = 64;

export type ReadyPack = Extract<MapPack, { status: 'ready' }>;

/** One tile of the picture: where it lies on the ground and the image to draw there. */
export interface BasemapTile {
  key: string;
  bounds: Bounds;
  href: string;
}

/** The picture under the plan, and the tile service it came from (for its credit). */
export interface BasemapPicture {
  basemap: TileService;
  tiles: BasemapTile[];
}

/**
 * The pack drawn under the plan: the newest ready one of the `prefer`red basemap (aerial, the
 * picture the design is drawn for, unless the map shows another), else the newest ready one.
 * None while every pack is building or failed.
 */
export function basemapPack(
  packs: readonly MapPack[] | undefined,
  prefer: BasemapId = CLUB_MAP_BASEMAP,
): ReadyPack | undefined {
  const ready = (packs ?? [])
    .filter((p): p is ReadyPack => p.status === 'ready' && basemapBySource(p.source) !== undefined)
    .sort((a, b) => Date.parse(b.builtAt) - Date.parse(a.builtAt));
  return ready.find((p) => basemapBySource(p.source)!.id === prefer) ?? ready[0];
}

/**
 * The live USGS tiles of one service covering a view, at the whole tile zoom nearest the view's
 * (the deepest level it serves when closer in, drawn larger), as plain images: the shared
 * TILE_SERVICES template, an export's filled with each tile's box. None above its first zoom.
 */
export function liveTiles(
  id: TileServiceId,
  projection: Projection,
  width: number,
  height: number,
): BasemapPicture {
  const service = TILE_SERVICES[id];
  const zoom = Math.round(projection.view.zoom);
  if (zoom < service.minTileZoom) return { basemap: service, tiles: [] };
  const z = Math.min(service.maxTileZoom, zoom);
  const [west, north] = projection.unproject(0, 0);
  const [east, south] = projection.unproject(width, height);
  const range = tileRangeAt([west, south, east, north], z);
  const tiles: BasemapTile[] = [];
  for (let x = range.minX; x <= range.maxX; x++)
    for (let y = range.minY; y <= range.maxY; y++)
      tiles.push({
        key: `${id}/${z}/${x}/${y}`,
        bounds: tileBounds(z, x, y),
        href: tileUrl(id, z, x, y),
      });
  return { basemap: service, tiles };
}

/** The deepest zoom in the archive whose tiles over its bounds stay within `maxTiles`. */
export function basemapZoom(header: PmtilesHeader, maxTiles = BASEMAP_MAX_TILES): number {
  for (let z = header.maxZoom; z > header.minZoom; z--) {
    if (rangeTileCount(tileRangeAt(header.bounds, z)) <= maxTiles) return z;
  }
  return header.minZoom;
}

const MIME: Partial<Record<number, string>> = {
  [TILE_TYPE.jpeg]: 'image/jpeg',
  [TILE_TYPE.png]: 'image/png',
  [TILE_TYPE.webp]: 'image/webp',
};

/** A data: URL for image bytes (img-src allows data:, not blob:). */
function dataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

export interface BasemapDeps {
  /** Range reads of the archive (default: same-origin fetch of the pack's path). */
  read?: RangeReader;
  gunzip?: Gunzip;
}

/** Reads one zoom level of a ready pack: the tiles over its bounds, as images. */
export async function loadBasemap(
  pack: ReadyPack,
  deps: BasemapDeps = {},
): Promise<BasemapPicture> {
  const basemap = basemapBySource(pack.source);
  if (!basemap) throw new Error('unknown basemap');
  const archive = await openPmtiles(deps.read ?? fetchRangeReader(mapPackPath(pack)), {
    ...(deps.gunzip ? { gunzip: deps.gunzip } : {}),
  });
  const mime = MIME[archive.header.tileType];
  if (!mime) throw new Error('not an image pack');
  const range = tileRangeAt(archive.header.bounds, basemapZoom(archive.header));
  const wanted: { x: number; y: number }[] = [];
  for (let x = range.minX; x <= range.maxX; x++)
    for (let y = range.minY; y <= range.maxY; y++) wanted.push({ x, y });
  const tiles = await Promise.all(
    wanted.map(async ({ x, y }) => {
      const bytes = await archive.getTile(range.z, x, y);
      return bytes
        ? {
            key: `${range.z}/${x}/${y}`,
            bounds: tileBounds(range.z, x, y),
            href: dataUrl(bytes, mime),
          }
        : null;
    }),
  );
  return { basemap, tiles: tiles.filter((t): t is BasemapTile => t !== null) };
}

/**
 * The picture of the club's pack, once read; null until then, and for good when there is no
 * ready pack or it cannot be read (offline): the plan then stands on its own. Only reads.
 */
export function useBasemap(pack: ReadyPack | undefined, deps?: BasemapDeps): BasemapPicture | null {
  const [picture, setPicture] = useState<{ key: string; value: BasemapPicture } | null>(null);
  const key = pack?.s3Key;
  useEffect(() => {
    if (!pack) return;
    let live = true;
    loadBasemap(pack, deps).then(
      (value) => live && setPicture({ key: pack.s3Key, value }),
      () => undefined,
    );
    return () => {
      live = false;
    };
    // The pack's key names its archive; deps are fixed for a page's life.
  }, [key]);
  return picture && picture.key === key ? picture.value : null;
}

/**
 * A club map's picture and layers, as My club draws them: the layer choices this browser made
 * last (pass `layers` and `setLayers` to ClubMap's `layers` and `onLayersChange`), remembered
 * across reloads so every club map opens the same way, and the club's newest ready pack of the
 * chosen basemap's base (ClubMap's `basemap`), which still shows when the live tiles cannot load.
 * `saved` is each basemap with a ready pack (its Layers badge reads Offline).
 */
export function useClubBasemap(packs: readonly MapPack[] | undefined): {
  layers: LayerChoices;
  setLayers: (layers: LayerChoices) => void;
  basemap: BasemapPicture | null;
  saved: BasemapId[];
} {
  const [layers, setLayersState] = useState<LayerChoices>(storedLayerChoices);
  const setLayers = (next: LayerChoices) => {
    setLayersState(next);
    storeLayerChoices(next);
  };
  const saved = (packs ?? []).flatMap((p) =>
    p.status === 'ready' && basemapBySource(p.source) ? [basemapBySource(p.source)!.id] : [],
  );
  return {
    layers,
    setLayers,
    basemap: useBasemap(basemapPack(packs, baseOf(layers.basemap))),
    saved,
  };
}

/** The live tiles of one raster the map draws, at its opacity. */
export interface LivePicture {
  picture: BasemapPicture;
  opacity: number;
}

/**
 * liveTiles for each raster the choices draw (shared `rasterDraws`: the basemap, Hybrid's preset,
 * the overlays on), bottom first, each at its opacity.
 */
export const liveRasters = (
  choices: LayerChoices,
  projection: Projection,
  width: number,
  height: number,
): LivePicture[] =>
  rasterDraws(choices).map((d: RasterDraw) => ({
    picture: liveTiles(d.service, projection, width, height),
    opacity: d.opacity,
  }));
