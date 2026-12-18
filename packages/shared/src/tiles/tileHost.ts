// The tile host (owner decision D4, 2026-12-06): one CloudFront host of ours that mirrors every
// tile the style catalog reads (the USGS aerial, the Tilezen elevation, the OpenFreeMap vectors
// and glyphs) and serves our own pre-built archives (contours, public land), so the web's
// connect-src and img-src list one host and an upstream outage is softened by the edge cache.
// Tiles only: nothing else goes through it. Free users may read it (D4); they still have no
// account and call nothing else of ours.
//
// Every mirror keeps the upstream's own path (the host only swaps the origin), so CloudFront
// needs no function to rewrite paths, and `viaTileHost` is a plain origin swap. The CDK
// (infra/src/stacks/tiles-stack.ts) builds one cache behaviour per entry of TILE_MIRRORS.

import type { MapPackReady } from '../club/clubMapPacks';
import { CONTOUR_ARCHIVE } from '../map/contours';
import { TILE_SERVICES, type StyleTilesId } from './maps';
import { PUBLIC_LAND_ARCHIVE } from '../map/publicLand';
import { hostedArchivePresence, TILE_HOST, type HostedArchive } from './tileOrigin';

export * from './tileOrigin';

/**
 * Our own pre-built archives on the tile host, each under its own prefix of the tile bucket: the
 * CDK serves and lets the build workflows upload exactly these prefixes (tiles-stack.ts), and
 * the shots' stand-in serves them from local files (web/scripts/tileHostStandIn.ts).
 */
export const ARCHIVE_SERVICES = {
  contours: CONTOUR_ARCHIVE,
  publicLand: PUBLIC_LAND_ARCHIVE,
} as const satisfies Partial<Record<StyleTilesId, HostedArchive>>;
/** The style's tile services that are one of our hosted archives (above). */
export type ArchiveServiceId = keyof typeof ARCHIVE_SERVICES;
export const HOSTED_ARCHIVES: readonly HostedArchive[] = Object.values(ARCHIVE_SERVICES);

/**
 * The field of a ready club map pack that holds the size of its extract of each hosted archive
 * (hostedArchivePackKey): the builder fills it, and the phone saves each one listed with the pack.
 */
export const PACK_EXTRACT_BYTES = {
  contours: 'contoursBytes',
  publicLand: 'publicLandBytes',
} as const satisfies Record<ArchiveServiceId, keyof MapPackReady>;

/** One extract a ready club map pack carries: its hosted archive and its size in bytes. */
export type PackExtract = { id: ArchiveServiceId; archive: HostedArchive; sizeBytes: number };

/**
 * The extracts a ready club map pack carries: each hosted archive whose size it lists above zero
 * (none where the archive does not reach the property, and on packs built before extracts).
 */
export function packExtracts(
  pack: Pick<MapPackReady, (typeof PACK_EXTRACT_BYTES)[ArchiveServiceId]>,
): PackExtract[] {
  return (Object.keys(PACK_EXTRACT_BYTES) as ArchiveServiceId[]).flatMap((id) => {
    const sizeBytes = pack[PACK_EXTRACT_BYTES[id]] ?? 0;
    return sizeBytes > 0 ? [{ id, archive: ARCHIVE_SERVICES[id], sizeBytes }] : [];
  });
}

/** What one look at the tile host found (`checkTileHost`). */
export type TileHostCheck = {
  /**
   * The tile services whose archive is not on the tile host yet (`hostedArchivePresence`
   * missing): what the layer picker's `missing` reads, app and web. One unknown (no signal) is
   * not counted missing.
   */
  missing: ArchiveServiceId[];
  /**
   * The host answered at all (present or missing): the phone has signal now, so a layer it has
   * not saved can still be fetched. False when every look failed (no signal, or the host down).
   */
  signal: boolean;
};

/** Looks at each hosted archive's first byte (one byte each): what is missing, and whether any answer came. */
export async function checkTileHost(
  fetchFn?: typeof fetch,
  host: string = TILE_HOST,
): Promise<TileHostCheck> {
  const ids = Object.keys(ARCHIVE_SERVICES) as ArchiveServiceId[];
  const presence = await Promise.all(
    ids.map((id) => hostedArchivePresence(ARCHIVE_SERVICES[id], fetchFn, host)),
  );
  return {
    missing: ids.filter((_, i) => presence[i] === 'missing'),
    signal: presence.some((p) => p !== 'unknown'),
  };
}

/** OpenFreeMap's glyphs (the basemap's names), upstream. */
export const OPENFREEMAP_GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

/** How long the edge keeps a mirrored tile, in seconds. */
export const TILE_CACHE_SECONDS = {
  /** Never changes under its URL (dated or versioned paths, the Terrarium archive). */
  year: 365 * 24 * 3600,
  /** Republished rarely and never urgently (USGS imagery, glyphs). */
  month: 30 * 24 * 3600,
  /** Our copy of OpenFreeMap's TileJSON, which names its current weekly build. */
  hour: 3600,
} as const;
export type TileCache = keyof typeof TILE_CACHE_SECONDS;

/** One upstream path the tile host mirrors, at the same path. */
export type TileMirror = {
  /** CloudFront-safe id (letters only). */
  id: string;
  /** The upstream origin, `https://host`. */
  upstream: string;
  /** The path prefix mirrored, starting and ending with `/`. */
  prefix: string;
  cache: TileCache;
};

/** `upstream` and the first `depth` path segments of a URL template, as a mirror. */
function mirrorOf(id: string, url: string, depth: number, cache: TileCache): TileMirror {
  const parsed = new URL(url.replace(/[{}]/g, ''));
  const segments = parsed.pathname.split('/').filter(Boolean).slice(0, depth);
  return { id, upstream: parsed.origin, prefix: `/${segments.join('/')}/`, cache };
}

/**
 * Everything the tile host mirrors, from the services' own URLs (maps.ts), so a URL changes in
 * one place. OpenFreeMap's vector tiles sit under `/planet/<build>/`; its TileJSON (`/planet`
 * itself) is our own copy, OPENFREEMAP_TILEJSON.
 */
export const TILE_MIRRORS: readonly TileMirror[] = [
  mirrorOf('aerial', TILE_SERVICES.aerial.tileUrl, 4, 'month'),
  mirrorOf('dem', TILE_SERVICES.dem.tileUrl, 2, 'year'),
  mirrorOf('vectors', `${TILE_SERVICES.vectors.tileUrl}/{build}`, 1, 'year'),
  mirrorOf('glyphs', OPENFREEMAP_GLYPHS, 1, 'month'),
];

/**
 * OpenFreeMap's TileJSON names the current build's tiles on its own host. Our copy at the same
 * path names them on the tile host: the tile host's Lambda (infra/lambda/tilejson-mirror)
 * writes it into the tile bucket at `key` during deploys and every hour.
 */
export const OPENFREEMAP_TILEJSON = {
  upstream: TILE_SERVICES.vectors.tileUrl,
  key: new URL(TILE_SERVICES.vectors.tileUrl).pathname.slice(1),
  contentType: 'application/json',
  cacheControl: `public, max-age=${TILE_CACHE_SECONDS.hour}`,
} as const;

/** The mirror a URL is under, if any. */
const mirrorFor = (url: string): TileMirror | undefined =>
  TILE_MIRRORS.find((m) => url.startsWith(`${m.upstream}${m.prefix}`));

/**
 * A tile URL (or template) as the tile host serves it: the same path on `host`. A URL the host
 * does not mirror, or no host, stays as it is.
 */
export function viaTileHost(url: string, host: string | null = TILE_HOST): string {
  if (!host) return url;
  if (url === OPENFREEMAP_TILEJSON.upstream) return `${host}/${OPENFREEMAP_TILEJSON.key}`;
  const mirror = mirrorFor(url);
  return mirror ? host + url.slice(mirror.upstream.length) : url;
}

/**
 * The upstream URL a tile host URL mirrors (null: one of our own files, or not the host's). For
 * checks that run before the host is deployed (web/scripts), which fetch upstream instead.
 */
export function upstreamOf(url: string, host: string | null = TILE_HOST): string | null {
  if (!host || !url.startsWith(`${host}/`)) return null;
  const path = url.slice(host.length);
  if (path === `/${OPENFREEMAP_TILEJSON.key}`) return null;
  const mirror = TILE_MIRRORS.find((m) => path.startsWith(m.prefix));
  return mirror ? mirror.upstream + path : null;
}

/**
 * OpenFreeMap's TileJSON with its tiles on the tile host. Throws on anything that is not a
 * TileJSON whose every tile is under the vectors mirror (the copy is never half right).
 */
export function mirrorTileJson(upstream: unknown, host: string): Record<string, unknown> {
  const json = upstream as { tiles?: unknown };
  if (
    typeof json !== 'object' ||
    json === null ||
    !Array.isArray(json.tiles) ||
    json.tiles.length === 0
  )
    throw new Error('not a TileJSON with tiles');
  const tiles = json.tiles.map((tile: unknown) => {
    const url = typeof tile === 'string' ? viaTileHost(tile, host) : null;
    if (!url?.startsWith(`${host}/`)) throw new Error('a TileJSON tile is outside the mirror');
    return url;
  });
  return { ...(json as Record<string, unknown>), tiles };
}
