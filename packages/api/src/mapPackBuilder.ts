/**
 * Club map packs (Milestone 12): an on-demand Lambda builds one PMTiles archive of the
 * club's property for one basemap, from the same USGS tiles the app uses
 * (@huntclub/shared maps), and records it as the club's map pack. Admins start it
 * through POST /clubs/:clubId/map-packs; nothing runs on a schedule.
 */
import { type ClubData, isClubDataError, SERVICE } from '@huntclub/club-data';
import {
  type Gunzip,
  openPmtiles,
  type RangeReader,
  TILE_TYPE,
  type Tile,
  writePmtiles,
} from '@huntclub/pmtiles';
import {
  BASEMAPS,
  CONTOUR_ARCHIVE,
  CONTOURS,
  hostedArchivePackKey,
  MAP_PACK_LIMITS,
  PUBLIC_LAND,
  PUBLIC_LAND_ARCHIVE,
  PUBLIC_LAND_FIELDS,
  STYLE_TILES,
  TILE_FETCH_POLICY,
  type MapPack,
  type MapPackBuild,
  MapPackBuildSchema,
  estimatePack,
  mapPackKey,
  tileRanges,
  tileUrl,
  tilesInBounds,
  type Bounds,
  type HostedArchive,
  type MapPackReady,
  type TileService,
} from '@huntclub/shared';

/** A failure whose message is safe to show admins as the pack's reason. */
export class MapPackBuildError extends Error {}

/** Shown when a build fails for a reason we did not anticipate (details stay in logs). */
const UNEXPECTED = 'the build failed; try again later';

/** Fetches one tile; null when the service has no tile there (404). */
export type TileFetcher = (url: string) => Promise<Uint8Array | null>;

export interface PoliteFetchOptions {
  fetch: (
    url: string,
    init: { headers: Record<string, string> },
  ) => Promise<{
    status: number;
    arrayBuffer(): Promise<ArrayBuffer>;
  }>;
  /** Identifies us to USGS (no personal data). */
  userAgent: string;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

/** A fetcher that keeps to TILE_FETCH_POLICY's rate and retries transient failures. */
export function politeTileFetcher(options: PoliteFetchOptions): TileFetcher {
  const sleep = options.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = options.now ?? Date.now;
  const spacing = 1000 / TILE_FETCH_POLICY.perSecond;
  let nextStart = 0;
  const waitTurn = async () => {
    const at = Math.max(now(), nextStart);
    nextStart = at + spacing;
    if (at > now()) await sleep(at - now());
  };
  return async (url) => {
    for (let attempt = 0; ; attempt++) {
      await waitTurn();
      let status = 0;
      try {
        const res = await options.fetch(url, { headers: { 'user-agent': options.userAgent } });
        status = res.status;
        if (status === 200) return new Uint8Array(await res.arrayBuffer());
        if (status === 404) return null;
      } catch {
        status = 0; // network error: retry
      }
      const transient = status === 0 || status === 429 || status >= 500;
      if (!transient || attempt >= TILE_FETCH_POLICY.retries) {
        throw new MapPackBuildError(`USGS tiles could not be fetched (${status || 'network'})`);
      }
      await sleep(TILE_FETCH_POLICY.backoffMs * 2 ** attempt);
    }
  };
}

/** Runs `work` over items with at most `limit` in flight. */
async function pool<T, R>(
  items: Iterable<T>,
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const queue = [...items];
  const results: R[] = [];
  const runners = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift())
      results.push(await work(item));
  });
  await Promise.all(runners);
  return results;
}

export interface MapPackBuilderDeps {
  data: ClubData;
  fetchTile: TileFetcher;
  /** Stores the archive (S3, under packs/). */
  putObject: (key: string, body: Buffer) => Promise<void>;
  /**
   * Range reads of each hosted archive a pack carries an extract of (PACK_EXTRACTS: the contours,
   * public land); one left out: packs get none of it.
   */
  extracts?: Partial<Record<PackExtractId, RangeReader>>;
  /**
   * Where the builder notes what it left out (ids only): an extract that failed (the pack is
   * ready without it), or a pack no longer building when it settled.
   */
  warn?: (message: string) => void;
  now?: () => Date;
}

/**
 * Builds, uploads and records one club map pack. Any failure marks the pack failed
 * (which frees the club for the next build) and is rethrown for the Lambda's logs.
 *
 * A pack no longer building when it settles: null, nothing rethrown (there is nothing to retry).
 * Settling is conditioned on the pack item (club-data mapPacks.ts settle); where the pack (its
 * property, its club) was deleted while it built, club-data removes the files this build
 * uploaded, so none are left behind.
 */
export async function buildMapPack(
  input: unknown,
  deps: MapPackBuilderDeps,
): Promise<MapPack | null> {
  const build: MapPackBuild = MapPackBuildSchema.parse(input);
  const gone = () => {
    deps.warn?.(`map pack ${build.packId}: no longer building (deleted while it built)`);
    return null;
  };
  try {
    const sizeBytes = await buildArchive(build, deps);
    const extracts: Partial<MapPackReady> = {};
    for (const id of PACK_EXTRACT_IDS) {
      const bytes = await buildExtract(id, build, deps);
      if (bytes !== null) extracts[PACK_EXTRACTS[id].bytesField] = bytes;
    }
    const builtAt = (deps.now?.() ?? new Date()).toISOString();
    const ready = { sizeBytes, builtAt, ...extracts };
    return await deps.data.finishMapPack(
      SERVICE,
      build.clubId,
      build.packId,
      ready,
      build.requestedBy,
    );
  } catch (error) {
    if (isClubDataError(error, 'not_found')) return gone();
    const reason = error instanceof MapPackBuildError ? error.message : UNEXPECTED;
    try {
      await deps.data.failMapPack(SERVICE, build.clubId, build.packId, reason);
    } catch (e) {
      if (isClubDataError(e, 'not_found')) return gone();
      throw e;
    }
    throw error;
  }
}

/** Fetches the tiles, writes the PMTiles archive and uploads it; returns its size. */
async function buildArchive(build: MapPackBuild, deps: MapPackBuilderDeps): Promise<number> {
  const { clubId, packId, basemap, bounds, minZoom, maxZoom } = build;
  // The API checked these; check again, the Lambda must never exceed the caps.
  const estimate = estimatePack(bounds, minZoom, maxZoom, basemap, MAP_PACK_LIMITS);
  if (estimate.overLimit) {
    throw new MapPackBuildError(`the property is too big for one pack (${estimate.overLimit})`);
  }
  const fetched = await pool(
    tilesInBounds(bounds, minZoom, maxZoom),
    TILE_FETCH_POLICY.concurrency,
    async (t) => {
      const data = await deps.fetchTile(tileUrl(basemap, t.z, t.x, t.y));
      return data ? ({ ...t, data } satisfies Tile) : null;
    },
  );
  const tiles = fetched.filter((t): t is Tile => t !== null);
  const base = BASEMAPS[basemap];
  const archive = writePmtiles(tiles, {
    tileType: TILE_TYPE.jpeg,
    bounds,
    metadata: {
      name: `${base.label} map pack`,
      attribution: base.attribution,
      source: base.source,
    },
  });
  if (archive.length > MAP_PACK_LIMITS.maxBytes) {
    throw new MapPackBuildError('the property is too big for one pack (bytes)');
  }
  await deps.putObject(mapPackKey(clubId, packId), archive);
  return archive.length;
}

/**
 * The hosted archives (tileOrigin.ts HostedArchive) a club pack carries an extract of, beside its
 * own archive: each one's tile service (its zooms), the pack field its size goes in, and the
 * vector layers the extract's metadata names.
 */
export const PACK_EXTRACTS = {
  contours: {
    archive: CONTOUR_ARCHIVE,
    service: STYLE_TILES.contours,
    bytesField: 'contoursBytes',
    vectorLayers: [{ id: CONTOURS.sourceLayer, fields: { [CONTOURS.field]: 'Number' } }],
  },
  publicLand: {
    archive: PUBLIC_LAND_ARCHIVE,
    service: STYLE_TILES.publicLand,
    bytesField: 'publicLandBytes',
    vectorLayers: [
      {
        id: PUBLIC_LAND.sourceLayer,
        fields: Object.fromEntries(Object.values(PUBLIC_LAND_FIELDS).map((f) => [f, 'String'])),
      },
    ],
  },
} as const satisfies Record<
  string,
  {
    archive: HostedArchive;
    service: TileService;
    bytesField: keyof MapPackReady;
    vectorLayers: readonly object[];
  }
>;
export type PackExtractId = keyof typeof PACK_EXTRACTS;
export const PACK_EXTRACT_IDS = Object.keys(PACK_EXTRACTS) as PackExtractId[];

/**
 * The tiles of a hosted archive a pack covers (the pmtiles extract approach, done with our own
 * reader and writer): the archive's tiles over the pack's bounds, at the pack's zooms the archive
 * holds (`service`'s, 512 px vector tiles: map zoom = tile zoom). Empty where the archive does
 * not reach yet.
 */
export async function extractArchive(
  read: RangeReader,
  service: Pick<TileService, 'minTileZoom' | 'maxTileZoom' | 'tileSize'>,
  bounds: Readonly<Bounds>,
  minZoom: number,
  maxZoom: number,
  options: { gunzip?: Gunzip } = {},
): Promise<Tile[]> {
  const from = Math.max(minZoom, service.minTileZoom);
  if (from > Math.min(maxZoom, service.maxTileZoom)) return [];
  const archive = await openPmtiles(read, options);
  const tiles: Tile[] = [];
  const grid = { tileSize: service.tileSize, maxTileZoom: service.maxTileZoom };
  for (const r of tileRanges(bounds, from, maxZoom, grid))
    for (let x = r.minX; x <= r.maxX; x++)
      for (let y = r.minY; y <= r.maxY; y++) {
        const data = await archive.getTile(r.z, x, y);
        if (data) tiles.push({ z: r.z, x, y, data });
      }
  return tiles;
}

/**
 * Cuts the pack's part of one hosted archive and uploads it beside the pack
 * (hostedArchivePackKey); returns its size, or null for none. Extracts are extra: a failure
 * leaves the pack ready without it.
 */
async function buildExtract(
  id: PackExtractId,
  build: MapPackBuild,
  deps: MapPackBuilderDeps,
): Promise<number | null> {
  const read = deps.extracts?.[id];
  if (!read) return null;
  const { archive, service, vectorLayers } = PACK_EXTRACTS[id];
  try {
    const tiles = await extractArchive(read, service, build.bounds, build.minZoom, build.maxZoom);
    if (tiles.length === 0) return null;
    const extract = writePmtiles(tiles, {
      tileType: TILE_TYPE.mvt,
      gzipTiles: true,
      bounds: build.bounds,
      metadata: {
        name: service.label,
        attribution: service.attribution,
        vector_layers: vectorLayers,
      },
    });
    await deps.putObject(
      hostedArchivePackKey(mapPackKey(build.clubId, build.packId), archive),
      extract,
    );
    return extract.length;
  } catch {
    deps.warn?.(`map pack ${build.packId}: no ${id} (the hosted archive could not be read)`);
    return null;
  }
}
