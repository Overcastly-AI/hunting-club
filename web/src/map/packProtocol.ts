// The club's map pack as MapLibre reads it on the web: a PMTiles archive the map-pack builder
// wrote to the web bucket (packs/<clubId>/<packId>.pmtiles), served by CloudFront from the
// admin's own origin. MapLibre asks for `pmtiles://<path>/{z}/{x}/{y}` (`packTiles`); this
// protocol reads each tile with same-origin range requests (connect-src 'self') through our own
// reader (@huntclub/pmtiles), each archive opened once for the page. The app reads its saved
// file with MapLibre Native's own pmtiles:// instead (the shared `clubPackSource` either way).
// The style catalog's contours are an archive too, on the tile host: their vector source's
// `url: pmtiles://<archive URL>` is answered with a TileJSON of the archive's own tiles
// (`archiveTileJson`), as MapLibre Native's pmtiles:// does on the phone. A hosted archive not
// uploaded yet (a 404) draws nothing, quietly, as MapLibre Native's does (`MISSING_TILEJSON`).
import {
  basemapBySource,
  clubPackSource,
  serviceCredit,
  mapPackPath,
  type MapPack,
  type MapStyleSource,
} from '@huntclub/shared';
import {
  fetchRangeReader,
  openPmtiles,
  PmtilesMissingError,
  type Gunzip,
  type PmtilesArchive,
  type RangeReader,
} from '@huntclub/pmtiles/reader';

export const PACK_PROTOCOL = 'pmtiles';

export type ReadyPack = Extract<MapPack, { status: 'ready' }>;

/** The tile template MapLibre asks the protocol for: the archive's path, then z, x and y. */
export const packTiles = (path: string): string[] => [`${PACK_PROTOCOL}://${path}/{z}/{x}/{y}`];

/** A ready pack as the style's club pack source, read through `packTile`. */
export function packSource(pack: ReadyPack): MapStyleSource {
  const basemap = basemapBySource(pack.source);
  return clubPackSource(
    pack,
    { tiles: packTiles(mapPackPath(pack)) },
    basemap ? serviceCredit(basemap) : '',
  );
}

export interface PackDeps {
  /** Range reads of an archive at a path (default: same-origin fetch). */
  read?: (path: string) => RangeReader;
  gunzip?: Gunzip;
}

const TILE = /^pmtiles:\/\/(.+)\/(\d+)\/(\d+)\/(\d+)$/;
const ARCHIVE = /^pmtiles:\/\/(.+\.pmtiles)$/;

/** The TileJSON MapLibre reads a `pmtiles://<path>` source's tiles, zooms and bounds from. */
export const archiveTileJson = (path: string, archive: PmtilesArchive) => ({
  tilejson: '3.0.0',
  tiles: packTiles(path),
  minzoom: archive.header.minZoom,
  maxzoom: archive.header.maxZoom,
  bounds: archive.header.bounds,
});

/**
 * The TileJSON of a whole archive that is not there (a hosted archive not uploaded yet): its
 * tiles, which the protocol answers empty, so the layer draws nothing and nothing is an error.
 */
export const missingTileJson = (path: string) => ({ tilejson: '3.0.0', tiles: packTiles(path) });

const unreadable = new Set<(path: string) => void>();

/**
 * Calls `listener` with a pack's path each time its archive cannot be opened (a 404, bytes that
 * are not an archive, no connection): the map says it could not load the pack and draws without
 * it. Returns the call that stops listening.
 */
export function onPackUnreadable(listener: (path: string) => void): () => void {
  unreadable.add(listener);
  return () => void unreadable.delete(listener);
}

/**
 * The protocol's handler (MapLibre's addProtocol): the tile's bytes from its archive. The
 * source's bounds and zooms (`clubPackSource`, in the archive's tile zooms) keep MapLibre to the
 * tiles the pack holds; one it still lacks (a gap the builder could not fetch) is an empty tile,
 * which MapLibre draws as nothing, so the base under the pack shows there, and no error. A whole
 * archive (`url: pmtiles://`: our hosted archives, the contours and public land) that is missing
 * (a 404) is the same: an empty layer, not asked for again this page, and no error. A club pack
 * that cannot be read, any other failure (offline, a 5xx, not an archive), or a URL that is not
 * a pack tile, still fails.
 */
export function packProtocol(deps: PackDeps = {}) {
  /** Each archive opened, or null: a whole archive that is missing. */
  const archives = new Map<string, Promise<PmtilesArchive | null>>();
  /** The paths MapLibre asked for whole (the hosted archives). */
  const wholes = new Set<string>();
  const open = (path: string) => {
    let archive = archives.get(path);
    if (!archive) {
      archive = openPmtiles((deps.read ?? fetchRangeReader)(path), {
        ...(deps.gunzip ? { gunzip: deps.gunzip } : {}),
      }).catch((error: unknown) => {
        if (error instanceof PmtilesMissingError && wholes.has(path)) return null;
        // An archive that cannot be opened (offline) is tried again on the next tile.
        archives.delete(path);
        for (const listener of unreadable) listener(path);
        throw error;
      });
      archives.set(path, archive);
    }
    return archive;
  };
  return async (params: { url: string }): Promise<{ data: ArrayBuffer | object }> => {
    const whole = ARCHIVE.exec(params.url);
    if (whole) {
      const path = whole[1]!;
      wholes.add(path);
      const archive = await open(path);
      return { data: archive ? archiveTileJson(path, archive) : missingTileJson(path) };
    }
    const match = TILE.exec(params.url);
    if (!match) throw new Error('not a map pack tile');
    const [, path, z, x, y] = match;
    const bytes = await (await open(path!))?.getTile(Number(z), Number(x), Number(y));
    // No content: MapLibre's raster and vector sources read an empty body as a tile with nothing
    // to draw (a fresh buffer each time: MapLibre may transfer it).
    return { data: bytes ? bytes.slice().buffer : new ArrayBuffer(0) };
  };
}
