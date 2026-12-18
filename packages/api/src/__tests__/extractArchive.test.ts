// A club pack's extract of each hosted archive (the contours, public land), cut with our own
// reader (no network).
import { gunzipSync } from 'node:zlib';
import { TILE_TYPE, writePmtiles, type Tile } from '@huntclub/pmtiles';
import { tileRanges, type Bounds } from '@huntclub/shared';
import { extractArchive, PACK_EXTRACT_IDS, PACK_EXTRACTS } from '../mapPackBuilder';

const BOUNDS: Bounds = [-85.82, 33.47, -85.8, 33.49];
/** The pack's part of the map: BOUNDS from `minZoom` to `maxZoom`. */
const area = (minZoom: number, maxZoom: number) => ({ bounds: BOUNDS, minZoom, maxZoom });
const gunzip = async (bytes: Uint8Array) => new Uint8Array(gunzipSync(bytes));

describe.each(PACK_EXTRACT_IDS.map((id) => [id, PACK_EXTRACTS[id].service] as const))(
  'extractArchive: %s',
  (_, service) => {
    const { minTileZoom: min, maxTileZoom: max } = service;
    /** A hosted archive with one tile at a corner of BOUNDS's range at each of its zooms. */
    const hosted = (() => {
      const tiles: Tile[] = tileRanges(BOUNDS, min, max, service).map((r) => ({
        z: r.z,
        x: r.minX,
        y: r.minY,
        data: Buffer.from(`mvt ${r.z}/${r.minX}/${r.minY}`),
      }));
      // One tile well outside the property: never cut into the pack.
      tiles.push({ z: max, x: 0, y: 0, data: Buffer.from('elsewhere') });
      return writePmtiles(tiles, { tileType: TILE_TYPE.mvt, bounds: BOUNDS, gzipTiles: true });
    })();
    const read = async (offset: number, length: number) =>
      new Uint8Array(hosted.subarray(offset, offset + length));
    const zooms = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => from + i);

    it("cuts the archive's tiles over the bounds at the pack's zooms, plain", async () => {
      const tiles = await extractArchive(read, service, area(0, max + 2), { gunzip });
      expect(tiles.map((t) => t.z).sort((a, b) => a - b)).toEqual(zooms(min, max));
      for (const t of tiles)
        expect(Buffer.from(t.data).toString()).toBe(`mvt ${t.z}/${t.x}/${t.y}`);
    });

    it('keeps to the zooms the pack has', async () => {
      const tiles = await extractArchive(read, service, area(max - 1, max - 1), { gunzip });
      expect(tiles.map((t) => t.z)).toEqual([max - 1]);
    });

    it('reads nothing for a pack drawn only above the archive', async () => {
      const reads = jest.fn(read);
      expect(await extractArchive(reads, service, area(0, min - 1), { gunzip })).toEqual([]);
      expect(reads).not.toHaveBeenCalled();
    });
  },
);
