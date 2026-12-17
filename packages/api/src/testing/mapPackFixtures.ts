/**
 * Fixtures of the map-pack builder's tests, on DynamoDB Local (mapPackBuilder.db) and in memory
 * (mapPackBuilder): a property's bounds, the builder's stand-in USGS and S3, a hosted archive to
 * cut extracts of, and the PMTiles header fields the tests read. No network.
 */
import type { ClubData } from '@huntclub/club-data';
import { type RangeReader, TILE_TYPE, writePmtiles } from '@huntclub/pmtiles';
import { type Bounds, tileRanges } from '@huntclub/shared';
import type { MapPackBuilderDeps } from '../mapPackBuilder';

/** A property's box of a few tiles at zoom 12. */
export const PACK_BOUNDS: Bounds = [-90.01, 40.0, -89.99, 40.02];

/** The builder over `data`: every USGS tile a JPEG, every upload accepted, unless `over` says. */
export const builderDeps = (
  data: ClubData,
  over: Partial<MapPackBuilderDeps> = {},
): MapPackBuilderDeps => ({
  data,
  fetchTile: async () => Buffer.from('jpeg'),
  putObject: async () => undefined,
  ...over,
});

/**
 * A hosted vector archive (as the contours' and public land's) with one tile at a corner of
 * `bounds` at each of zooms 6 to 14, read by range as the builder reads S3.
 */
export function hostedArchiveReader(bounds: Bounds = PACK_BOUNDS): RangeReader {
  const hosted = writePmtiles(
    tileRanges(bounds, 6, 14, { tileSize: 512, maxTileZoom: 14 }).map((r) => ({
      z: r.z,
      x: r.minX,
      y: r.minY,
      data: Buffer.from(`mvt ${r.z}`),
    })),
    { tileType: TILE_TYPE.mvt, bounds, gzipTiles: true },
  );
  return async (offset, length) => new Uint8Array(hosted.subarray(offset, offset + length));
}

/** The PMTiles v3 header fields the tests check. */
export const pmtilesHeader = (archive: Buffer) => ({
  magic: archive.subarray(0, 7).toString('ascii'),
  version: archive.readUInt8(7),
  addressedTiles: Number(archive.readBigUInt64LE(72)),
  tileType: archive.readUInt8(99),
});
