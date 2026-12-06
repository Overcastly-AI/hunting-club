// The tile host (owner decision D4, 2026-12-06): one CloudFront host of ours that mirrors every
// tile the style catalog reads (the USGS aerial, PAD-US public land, the Tilezen elevation, the
// OpenFreeMap vectors and glyphs) and serves our own pre-built contours, so the web's
// connect-src and img-src list one host and an upstream outage is softened by the edge cache.
// Tiles only: nothing else goes through it. Free users may read it (D4); they still have no
// account and call nothing else of ours.
//
// Every mirror keeps the upstream's own path (the host only swaps the origin), so CloudFront
// needs no function to rewrite paths, and `viaTileHost` is a plain origin swap. The CDK
// (infra/src/stacks/tiles-stack.ts) builds one cache behaviour per entry of TILE_MIRRORS.

import { WEB_DOMAINS } from './app';
import { TILE_SERVICES } from './maps';

/** The tile host's name for an environment's web domain: `tiles.<domain>`. */
export const tileHostName = (webDomain: string): string => `tiles.${webDomain}`;

/**
 * The one config value: the origin the style catalog reads its tiles from. Null reads every
 * tile straight from its upstream host (the app's fallback, `MapStyleOptions.tileHost`).
 */
export const TILE_HOST: string | null = `https://${tileHostName(WEB_DOMAINS.dev)}`;

/** OpenFreeMap's glyphs (the basemap's names), upstream. */
export const OPENFREEMAP_GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

/** How long the edge keeps a mirrored tile, in seconds. */
export const TILE_CACHE_SECONDS = {
  /** Never changes under its URL (dated or versioned paths, the Terrarium archive). */
  year: 365 * 24 * 3600,
  /** Republished rarely and never urgently (USGS imagery, glyphs). */
  month: 30 * 24 * 3600,
  /** Drawn on request from data that changes a few times a year (PAD-US). */
  day: 24 * 3600,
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
  /** Whether the query string is part of the tile (a dynamic export's box and renderer). */
  query: boolean;
};

/** `upstream` and the first `depth` path segments of a URL template, as a mirror. */
function mirrorOf(
  id: string,
  url: string,
  depth: number,
  cache: TileCache,
  query = false,
): TileMirror {
  const parsed = new URL(url.replace(/[{}]/g, ''));
  const segments = parsed.pathname.split('/').filter(Boolean).slice(0, depth);
  return { id, upstream: parsed.origin, prefix: `/${segments.join('/')}/`, cache, query };
}

/**
 * Everything the tile host mirrors, from the services' own URLs (maps.ts), so a URL changes in
 * one place. OpenFreeMap's vector tiles sit under `/planet/<build>/`; its TileJSON (`/planet`
 * itself) is our own copy, OPENFREEMAP_TILEJSON.
 */
export const TILE_MIRRORS: readonly TileMirror[] = [
  mirrorOf('aerial', TILE_SERVICES.aerial.tileUrl, 4, 'month'),
  mirrorOf('publicLand', TILE_SERVICES.publicLand.tileUrl, 4, 'day', true),
  mirrorOf('dem', TILE_SERVICES.dem.tileUrl, 2, 'year'),
  mirrorOf('vectors', `${TILE_SERVICES.vectors.tileUrl}/{build}`, 1, 'year'),
  mirrorOf('glyphs', OPENFREEMAP_GLYPHS, 1, 'month'),
];

/**
 * OpenFreeMap's TileJSON names the current build's tiles on its own host. Our copy at the same
 * path names them on the tile host: the tile host's Lambda (infra/lambda/tilejson-mirror)
 * rewrites it every hour into the tile bucket at `key`.
 */
export const OPENFREEMAP_TILEJSON = {
  upstream: TILE_SERVICES.vectors.tileUrl,
  key: new URL(TILE_SERVICES.vectors.tileUrl).pathname.slice(1),
  contentType: 'application/json',
  cacheControl: `public, max-age=${TILE_CACHE_SECONDS.hour}`,
} as const;

/** Our own files on the tile host (the tile bucket): the pre-built contours, under this prefix. */
export const CONTOURS_PREFIX = 'contours/';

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
