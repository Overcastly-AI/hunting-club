// What the archive builds' command lines share (bin/contours.ts, bin/public-land.ts): their
// options, running GDAL and tippecanoe, checking a built archive and where its upload goes.
import { execFileSync } from 'node:child_process';
import { closeSync, openSync, readSync } from 'node:fs';
import { openPmtiles, TILE_TYPE } from '@huntclub/pmtiles';
import {
  hostedArchiveKey,
  MAP_PACK_OBJECT,
  tileXY,
  type HostedArchive,
  type TileService,
} from '@huntclub/shared';
import { getEnvConfig, tileBucketName, tileUploadRoleName } from '../../config';

/** Cheaha, Alabama's high point (in Talladega National Forest): where a build is checked. */
export const CHECK_AT = '-85.8086,33.4853';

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
 * Checks an archive the style and the pack builder can read: vector tiles, the service's zooms,
 * and a tile holding `sourceLayer` at `at` (lon,lat) at its deepest zoom. Throws on any problem.
 */
export async function verifyArchive(
  file: string,
  service: Pick<TileService, 'minTileZoom' | 'maxTileZoom'>,
  sourceLayer: string,
  at: string,
): Promise<void> {
  const [lon, lat] = at.split(',').map(Number);
  const fd = openSync(file, 'r');
  try {
    const archive = await openPmtiles(async (offset, length) => {
      const bytes = new Uint8Array(length);
      return bytes.subarray(0, readSync(fd, bytes, 0, length, offset));
    });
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
    console.log(
      `${file}: zooms ${header.minZoom}-${header.maxZoom}, ${tile?.length ?? 0} bytes at ${at}`,
    );
    if (problems.length) throw new Error(`not a ${sourceLayer} archive: ${problems.join('; ')}`);
  } finally {
    closeSync(fd);
  }
}

/**
 * For a workflow's $GITHUB_OUTPUT: where a build of `archive` goes (the tile bucket, under a new
 * version: the constant then moves to it) and the role that may put it there.
 */
export function uploadTarget(archive: HostedArchive, env?: string, version?: string): string {
  const config = getEnvConfig(env || undefined);
  const v = version || archive.version;
  return [
    `bucket=${tileBucketName(config)}`,
    `key=${hostedArchiveKey(archive, v)}`,
    `version=${v}`,
    `role=arn:aws:iam::${config.account}:role/${tileUploadRoleName(config)}`,
    `content_type=${MAP_PACK_OBJECT.contentType}`,
    `cache_control=${MAP_PACK_OBJECT.cacheControl}`,
  ].join('\n');
}
