// The streamed join (join.ts): archives that each own their tiles, joined without decoding a
// tile, read back with our reader and the reference one.
import { gunzipSync } from 'node:zlib';
import { Compression, PMTiles, type Source } from 'pmtiles';
import { tileIdToZxy, zxyToTileId } from '../format';
import { planJoin, writeJoin, type JoinInput } from '../join';
import { openPmtiles, readPmtilesIndex, type RangeReader } from '../reader';
import { TILE_TYPE, writePmtiles, type Tile } from '../writer';
import { BOUNDS, tilesAround } from './fixtures';

const gunzip = async (bytes: Uint8Array) => new Uint8Array(gunzipSync(bytes));
const bufferReader =
  (buf: Buffer): RangeReader =>
  async (offset, length) =>
    new Uint8Array(buf.subarray(offset, offset + length));

/** The joined archive's bytes, written through `writeJoin` in small chunks. */
async function join(inputs: JoinInput[], chunkBytes = 7) {
  const plan = await planJoin(inputs, { metadata: { name: 'joined' }, gunzip });
  const parts: Uint8Array[] = [];
  await writeJoin(
    plan,
    inputs,
    async (bytes) => void parts.push(Uint8Array.from(bytes)),
    chunkBytes,
  );
  const out = Buffer.concat(parts);
  expect(out.length).toBe(plan.size);
  return { plan, out };
}

/** Two archives over the same tiles, each a block's: x below 2^(z-1) or not at zoom 1+. */
const west = (z: number, x: number) => x < 2 ** (z - 1);

/** Tiles at zooms 1..4 over the whole world, `tag` in each's bytes; some sea tiles alike. */
function world(tag: string): Tile[] {
  const tiles: Tile[] = [];
  for (let z = 1; z <= 4; z++)
    for (let x = 0; x < 2 ** z; x++)
      for (let y = 0; y < 2 ** z; y++)
        tiles.push({
          z,
          x,
          y,
          data: Buffer.from(y === 0 ? `sea ${tag}` : `${tag} ${z}/${x}/${y}`),
        });
  return tiles;
}

const archive = (tiles: Tile[], metadata = {}) =>
  writePmtiles(tiles, { tileType: TILE_TYPE.mvt, bounds: BOUNDS, metadata });

it('numbers tiles back from their ids', () => {
  for (let z = 0; z <= 16; z += 4) {
    const n = 2 ** z;
    for (const [x, y] of [
      [0, 0],
      [n - 1, 0],
      [Math.floor(n / 3), Math.floor(n / 7)],
      [n - 1, n - 1],
    ])
      expect(tileIdToZxy(zxyToTileId(z, x!, y!))).toEqual({ z, x, y });
  }
});

it("keeps each input's own tiles, whole, and every one of them", async () => {
  const a = archive(world('a'), { vector_layers: [{ id: 'contour' }], name: 'a' });
  const b = archive(world('b'));
  const inputs: JoinInput[] = [
    { read: bufferReader(a), owns: (z, x) => west(z, x) },
    { read: bufferReader(b), owns: (z, x) => !west(z, x) },
  ];
  const { plan, out } = await join(inputs);
  expect(plan.tiles).toBe(world('a').length);

  const joined = await openPmtiles(bufferReader(out), { gunzip });
  for (const t of world('x')) {
    const tag = west(t.z, t.x) ? 'a' : 'b';
    const expected = t.y === 0 ? `sea ${tag}` : `${tag} ${t.z}/${t.x}/${t.y}`;
    expect(Buffer.from((await joined.getTile(t.z, t.x, t.y))!).toString()).toBe(expected);
  }
  expect(await joined.getTile(5, 0, 0)).toBeNull();

  const index = await readPmtilesIndex(bufferReader(out), { gunzip });
  expect(index.header).toMatchObject({ minZoom: 1, maxZoom: 4, tileType: TILE_TYPE.mvt });
  // The first input's metadata, under the join's own.
  expect(index.metadata).toEqual({ vector_layers: [{ id: 'contour' }], name: 'joined' });

  // The reference reader agrees.
  const source: Source = {
    getKey: () => 'joined',
    getBytes: async (offset, length) => ({
      data: Uint8Array.from(out.subarray(offset, offset + length)).buffer,
    }),
  };
  const pm = new PMTiles(source, undefined, async (data, compression) =>
    compression === Compression.Gzip ? Uint8Array.from(gunzipSync(Buffer.from(data))).buffer : data,
  );
  expect((await pm.getHeader()).numAddressedTiles).toBe(plan.tiles);
  const tile = await pm.getZxy(4, 15, 3);
  expect(Buffer.from(tile!.data).toString()).toBe('b 4/15/3');
});

it('stores the bytes an input shares between tiles once', async () => {
  const a = archive(world('a'));
  const { out } = await join([{ read: bufferReader(a), owns: () => true }]);
  // Same size as the input: the sea tiles' one content, nothing copied twice.
  expect(out.length).toBeLessThanOrEqual(a.length + 64);
});

it('refuses inputs that both own a tile, or own nothing', async () => {
  const a = archive(tilesAround(10, 11));
  const both = [
    { read: bufferReader(a), owns: () => true },
    { read: bufferReader(a), owns: () => true },
  ];
  await expect(planJoin(both, { gunzip })).rejects.toThrow('duplicate tile id');
  await expect(
    planJoin([{ read: bufferReader(a), owns: () => false }], { gunzip }),
  ).rejects.toThrow('own no tiles');
  await expect(planJoin([], { gunzip })).rejects.toThrow('nothing to join');
});

it('refuses archives of different tile types', async () => {
  const mvt = archive(tilesAround(10, 10));
  const png = writePmtiles(tilesAround(11, 11), { tileType: TILE_TYPE.png, bounds: BOUNDS });
  await expect(
    planJoin(
      [
        { read: bufferReader(mvt), owns: () => true },
        { read: bufferReader(png), owns: () => true },
      ],
      { gunzip },
    ),
  ).rejects.toThrow('differ in tile type');
});
