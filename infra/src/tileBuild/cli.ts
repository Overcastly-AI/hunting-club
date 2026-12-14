// What the archive builds' command lines share (bin/contours.ts, bin/public-land.ts): their
// options, running GDAL and tippecanoe, checking a built archive, whether the current one is up
// and where its upload goes.
import { execFileSync } from 'node:child_process';
import { closeSync, openSync, readSync } from 'node:fs';
import { fetchRangeReader, openPmtiles, TILE_TYPE, type RangeReader } from '@huntclub/pmtiles';
import {
  CHEAHA,
  hostedArchiveKey,
  hostedArchivePresence,
  MAP_PACK_OBJECT,
  tileXY,
  type HostedArchive,
  type TileService,
  promised,
} from '@huntclub/shared';
import { getEnvConfig, tileBucketName, tileUploadRoleName } from '../../config';

/** Where a build is checked (`--at lon,lat`): Cheaha, Alabama's high point. */
export const CHECK_AT = CHEAHA.join(',');

/** `--name value` from the arguments. */
export function option(args: string[], name: string, fallback?: string): string {
  const at = args.indexOf(`--${name}`);
  const value = at >= 0 ? args[at + 1] : fallback;
  if (value === undefined) throw new Error(`--${name} is required`);
  return value;
}

/** Runs a command (GDAL, tippecanoe), its output on ours. */
export const run = (command: string, args: string[], cwd?: string) =>
  execFileSync(command, args, { cwd, stdio: 'inherit' });

/**
 * Range reads of an archive: an http(s) URL (a presigned S3 URL, the tile host) or a local file.
 * The second value closes it.
 */
export function archiveReader(at: string): [RangeReader, () => void] {
  if (/^https?:\/\//.test(at)) return [fetchRangeReader(at), () => undefined];
  const fd = openSync(at, 'r');
  const read: RangeReader = (offset, length) =>
    promised(() => {
      const bytes = new Uint8Array(length);
      return bytes.subarray(0, readSync(fd, bytes, 0, length, offset));
    });
  return [read, () => closeSync(fd)];
}

/**
 * Checks an archive (a file or a URL: `archiveReader`) the style and the pack builder can read:
 * vector tiles, the service's zooms, and a tile holding `sourceLayer` at `at` (lon,lat) at its
 * deepest zoom. Reports a one-line summary (the CLI's console), then throws on any problem.
 */
export async function verifyArchive(
  file: string,
  service: Pick<TileService, 'minTileZoom' | 'maxTileZoom'>,
  sourceLayer: string,
  at: string,
  report: (line: string) => void,
): Promise<void> {
  const [lon, lat] = at.split(',').map(Number);
  const [read, close] = archiveReader(file);
  try {
    const archive = await openPmtiles(read);
    const { header } = archive;
    const xy = tileXY(lon!, lat!, service.maxTileZoom);
    const tile = await archive.getTile(service.maxTileZoom, xy.x, xy.y);
    const problems = [
      header.tileType !== TILE_TYPE.mvt && 'not vector tiles',
      header.minZoom !== service.minTileZoom && `min zoom ${header.minZoom}`,
      header.maxZoom !== service.maxTileZoom && `max zoom ${header.maxZoom}`,
      !tile && `no tile at ${at}`,
      tile && !Buffer.from(tile).includes(sourceLayer) && `no ${sourceLayer} layer`,
    ].filter(Boolean);
    report(
      `${file.replace(/\?.*$/, '')}: zooms ${header.minZoom}-${header.maxZoom}, ${tile?.length ?? 0} bytes at ${at}`,
    );
    if (problems.length) throw new Error(`not a ${sourceLayer} archive: ${problems.join('; ')}`);
  } finally {
    close();
  }
}

/**
 * For a workflow's $GITHUB_OUTPUT: whether the archive's current version (the coverage's,
 * tileCoverage.ts) is on the tile host. `build=true` when it is missing: the workflow builds and
 * uploads it; `build=false` when it is there (a key never changes, so it is never rebuilt).
 * Throws when the host's answer is neither (better a failed check than a rebuild over a key the
 * edge caches for a year).
 */
export async function archiveStatus(
  archive: HostedArchive,
  fetchFn?: typeof fetch,
): Promise<string> {
  const presence = await hostedArchivePresence(archive, fetchFn);
  if (presence === 'unknown')
    throw new Error(`could not tell whether ${hostedArchiveKey(archive)} is up`);
  return [`build=${presence === 'missing'}`, `version=${archive.version}`].join('\n');
}

/**
 * For a workflow's $GITHUB_OUTPUT: where a build of `archive` goes (the tile bucket, at the
 * archive's version: the coverage's, tileCoverage.ts) and the role that may put it there.
 */
export function uploadTarget(archive: HostedArchive, env?: string): string {
  const config = getEnvConfig(env || undefined);
  return [
    `bucket=${tileBucketName(config)}`,
    `key=${hostedArchiveKey(archive)}`,
    `version=${archive.version}`,
    `role=arn:aws:iam::${config.account}:role/${tileUploadRoleName(config)}`,
    `content_type=${MAP_PACK_OBJECT.contentType}`,
    `cache_control=${MAP_PACK_OBJECT.cacheControl}`,
  ].join('\n');
}
