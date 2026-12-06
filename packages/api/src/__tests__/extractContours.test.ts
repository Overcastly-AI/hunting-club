// A club pack's contour extract, cut from the hosted archive with our own reader (no network).
import { gunzipSync } from 'node:zlib';
import { TILE_TYPE, writePmtiles, type Tile } from '@huntclub/pmtiles';
import { CONTOURS, tileRanges, type Bounds } from '@huntclub/shared';
import { extractContours } from '../mapPackBuilder';

const BOUNDS: Bounds = [-85.82, 33.47, -85.8, 33.49];
const GRID = { tileSize: 512, maxTileZoom: CONTOURS.maxTileZoom };

/** A hosted archive with one tile at each corner of BOUNDS's ranges, zooms 10 to 14. */
const hosted = (() => {
  const tiles: Tile[] = tileRanges(BOUNDS, 10, 14, GRID).flatMap((r) => [
    { z: r.z, x: r.minX, y: r.minY, data: Buffer.from(`mvt ${r.z}/${r.minX}/${r.minY}`) },
  ]);
  // One tile well outside the property: never cut into the pack.
  tiles.push({ z: 14, x: 0, y: 0, data: Buffer.from('elsewhere') });
  return writePmtiles(tiles, { tileType: TILE_TYPE.mvt, bounds: BOUNDS, gzipTiles: true });
})();
const read = async (offset: number, length: number) =>
  new Uint8Array(hosted.subarray(offset, offset + length));
const gunzip = async (bytes: Uint8Array) => new Uint8Array(gunzipSync(bytes));

describe('extractContours', () => {
  it("cuts the archive's tiles over the bounds at the pack's zooms, plain", async () => {
    const tiles = await extractContours(read, BOUNDS, 8, 15, { gunzip });
    expect(tiles.map((t) => t.z).sort()).toEqual([10, 11, 12, 13, 14]);
    for (const t of tiles) expect(Buffer.from(t.data).toString()).toBe(`mvt ${t.z}/${t.x}/${t.y}`);
  });

  it('keeps to the zooms the pack has', async () => {
    const tiles = await extractContours(read, BOUNDS, 13, 13, { gunzip });
    expect(tiles.map((t) => t.z)).toEqual([13]);
  });

  it('reads nothing for a pack drawn only above the archive', async () => {
    const reads = jest.fn(read);
    expect(await extractContours(reads, BOUNDS, 8, 9, { gunzip })).toEqual([]);
    expect(reads).not.toHaveBeenCalled();
  });
});
