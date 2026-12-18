// The tile host's address (owner decision D4, 2026-12-06), apart from what it mirrors
// (tileHost.ts), so the tile services (maps.ts) can name our own files on it without a cycle.

import { fetchRangeReader, PmtilesMissingError } from '@huntclub/pmtiles/reader';

import { BUILD_ENVIRONMENT, httpsOrigin, WEB_DOMAINS } from '../app';

/** The tile host's name for an environment's web domain: `tiles.<domain>`. */
export const tileHostName = (webDomain: string): string => `tiles.${webDomain}`;

/**
 * The one config value: the origin the style catalog reads its tiles from
 * (`MapStyleOptions.tileHost` null reads every mirrored tile straight from its upstream host
 * instead: the app's fallback).
 */
export const TILE_HOST: string = httpsOrigin(tileHostName(WEB_DOMAINS[BUILD_ENVIRONMENT]));

/** Our own files on the tile host (the tile bucket): the pre-built contours, under this prefix. */
export const CONTOURS_PREFIX = 'contours/';
/** ... and the PAD-US public land tiles, under this one. */
export const PUBLIC_LAND_PREFIX = 'public-land/';

/**
 * One of our own pre-built vector archives on the tile host (the contours, public land): one
 * PMTiles file at `<prefix><version>/<file>` in the tile bucket. A new build goes up under a new
 * version and the constant then moves to it, so a key never changes under the map's feet and is
 * cached for a year at the edge.
 */
export type HostedArchive = {
  /** Its folder in the tile bucket, ending in `/`. */
  readonly prefix: string;
  /** The archive's file name, `<name>.pmtiles`. */
  readonly file: string;
  /** The build the style, the map-pack builder and the uploads read. */
  readonly version: string;
};

/** A hosted archive's key in the tile bucket (its path on the tile host), at a version. */
export const hostedArchiveKey = (archive: HostedArchive, version = archive.version): string =>
  `${archive.prefix}${version}/${archive.file}`;

/** A hosted archive on the tile host: only there (there is no upstream to fall back to). */
export const hostedArchiveUrl = (archive: HostedArchive, host: string = TILE_HOST): string =>
  `${host}/${hostedArchiveKey(archive)}`;

/**
 * A club map pack's extract of a hosted archive, beside the pack's own archive:
 * `packs/<clubId>/<packId>.<file>` (the builder cuts it out; the phone saves it with the pack).
 */
export const hostedArchivePackKey = (packKey: string, archive: HostedArchive): string =>
  packKey.replace(/\.pmtiles$/, `.${archive.file}`);

/** Whether a hosted archive is on the tile host (`hostedArchivePresence`). */
export type ArchivePresence = 'present' | 'missing' | 'unknown';

/**
 * Whether a hosted archive is on the tile host: its first byte, read as the map reads it
 * (`fetchRangeReader`). `missing` is a 404 (`PmtilesMissingError`: not built and uploaded yet,
 * so the layer picker says so and the build workflows build it); `unknown` is any other failure
 * (no signal, the host failing), which is never taken for missing.
 */
export async function hostedArchivePresence(
  archive: HostedArchive,
  fetchFn?: typeof fetch,
  host: string = TILE_HOST,
): Promise<ArchivePresence> {
  try {
    await fetchRangeReader(hostedArchiveUrl(archive, host), fetchFn)(0, 1);
    return 'present';
  } catch (error) {
    return error instanceof PmtilesMissingError ? 'missing' : 'unknown';
  }
}
