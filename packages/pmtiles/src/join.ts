/**
 * Joins archives that each own their own tiles (the contour build's blocks: every tile belongs
 * to exactly one input, `owns`) into one, streamed: no tile is decoded or merged, so the inputs
 * are read by range (an S3 URL, a file) and the output written as it goes (to S3 through a
 * pipe), and the disk never holds the joined archive. Two passes: every input's index first
 * (small), which fixes the output's directories, then each input's owned tiles, in its own
 * order, after them. Node (the writer's gzip).
 */
import { type Entry, tileIdToZxy } from './format';
import { type Gunzip, type PmtilesIndex, type RangeReader, readPmtilesIndex } from './reader';
import { archiveHead, pushEntry } from './writer';

export interface JoinInput {
  read: RangeReader;
  /** Whether this input's tile at z/x/y is the joined archive's (exactly one input's is). */
  owns: (z: number, x: number, y: number) => boolean;
}

/** One input's byte ranges, within its tile data, to copy in order. */
type Copy = { offset: number; length: number };

export interface JoinPlan {
  /** Everything before the tile data (header, directories, metadata). */
  head: Buffer;
  /** Each input's tile data (where it starts) and the ranges of it copied, in order. */
  copies: { dataOffset: number; ranges: Copy[] }[];
  /** The joined archive's size in bytes. */
  size: number;
  /** Tiles it addresses. */
  tiles: number;
}

/** Every input's index, in order. Throws when there is none, or they differ in tile type or compression. */
async function readIndexes(
  inputs: readonly JoinInput[],
  gunzip: Gunzip | undefined,
): Promise<PmtilesIndex[]> {
  const indexes: PmtilesIndex[] = [];
  for (const input of inputs)
    indexes.push(await readPmtilesIndex(input.read, gunzip ? { gunzip } : {}));
  const first = indexes[0];
  if (!first) throw new Error('nothing to join');
  for (const { header } of indexes)
    if (
      header.tileType !== first.header.tileType ||
      header.tileCompression !== first.header.tileCompression
    )
      throw new Error('the archives differ in tile type or compression');
  return indexes;
}

/** Each stored content an input keeps, by its offset in the input, and where it goes. */
type Kept = Map<number, { length: number; to: number }>;

/** The tiles one input owns (each with its content's offset in the input), what it keeps and their zooms. */
function ownedTiles(entries: readonly Entry[], owns: JoinInput['owns']) {
  const kept: Kept = new Map();
  const tiles: { tileId: number; from: number; length: number }[] = [];
  const zooms = new Set<number>();
  for (const e of entries)
    for (let tileId = e.tileId; tileId < e.tileId + e.runLength; tileId++) {
      const { z, x, y } = tileIdToZxy(tileId);
      if (!owns(z, x, y)) continue;
      tiles.push({ tileId, from: e.offset, length: e.length });
      kept.set(e.offset, { length: e.length, to: 0 });
      zooms.add(z);
    }
  return { tiles, kept, zooms: [...zooms] };
}

/**
 * Places one input's kept contents (by offset in the input) after the `dataLength` bytes already
 * placed, in the input's order so the copy reads it front to back; returns its ranges, coalesced,
 * and where the placed data now ends.
 */
function placeContents(kept: Kept, dataLength: number): { ranges: Copy[]; end: number } {
  const ranges: Copy[] = [];
  let to = dataLength;
  for (const from of [...kept.keys()].sort((a, b) => a - b)) {
    const content = kept.get(from)!;
    content.to = to;
    to += content.length;
    const last = ranges[ranges.length - 1];
    if (last && last.offset + last.length === from) last.length += content.length;
    else ranges.push({ offset: from, length: content.length });
  }
  return { ranges, end: to };
}

/** The box around every input's bounds. */
const joinedBounds = (indexes: readonly PmtilesIndex[]) =>
  indexes.reduce(
    (b, { header: { bounds: h } }) =>
      [
        Math.min(b[0], h[0]),
        Math.min(b[1], h[1]),
        Math.max(b[2], h[2]),
        Math.max(b[3], h[3]),
      ] as const,
    [Infinity, Infinity, -Infinity, -Infinity] as const,
  );

/**
 * The joined archive's layout: each input's owned tiles (runs split where ownership changes,
 * identical bytes within an input stored once), their data in input order, `metadata` over the
 * first input's. Throws when inputs differ in tile type or compression, or two own one tile.
 */
export async function planJoin(
  inputs: readonly JoinInput[],
  options: { metadata?: Record<string, unknown>; gunzip?: Gunzip } = {},
): Promise<JoinPlan> {
  const indexes = await readIndexes(inputs, options.gunzip);
  const first = indexes[0]!;

  const owned: { tileId: number; offset: number; length: number }[] = [];
  const copies: JoinPlan['copies'] = [];
  let dataLength = 0;
  let contents = 0;
  let minZoom = Infinity;
  let maxZoom = -Infinity;
  indexes.forEach(({ header, entries }, i) => {
    const { tiles, kept, zooms } = ownedTiles(entries, inputs[i]!.owns);
    minZoom = Math.min(minZoom, ...zooms);
    maxZoom = Math.max(maxZoom, ...zooms);
    const { ranges, end } = placeContents(kept, dataLength);
    dataLength = end;
    contents += kept.size;
    copies.push({ dataOffset: header.dataOffset, ranges });
    for (const t of tiles)
      owned.push({ tileId: t.tileId, offset: kept.get(t.from)!.to, length: t.length });
  });
  if (owned.length === 0) throw new Error('the archives own no tiles');

  owned.sort((a, b) => a.tileId - b.tileId);
  const entries: Entry[] = [];
  for (const t of owned) pushEntry(entries, t.tileId, t.offset, t.length);

  const head = archiveHead(entries, {
    tileType: first.header.tileType,
    tileCompression: first.header.tileCompression,
    bounds: joinedBounds(indexes),
    minZoom,
    maxZoom,
    metadata: { ...first.metadata, ...options.metadata },
    clustered: false,
    addressedTiles: owned.length,
    tileContents: contents,
    dataLength,
  });
  return { head, copies, size: head.length + dataLength, tiles: owned.length };
}

/** Reads of at most this many bytes while copying (each is held in memory once). */
export const JOIN_CHUNK_BYTES = 32 * 1024 * 1024;

/**
 * Writes the joined archive `plan` lays out: its head, then each input's ranges, read in chunks.
 * `write` takes the bytes in order (a file, or a pipe to S3) and resolves when it may take more.
 */
export async function writeJoin(
  plan: JoinPlan,
  inputs: readonly JoinInput[],
  write: (bytes: Uint8Array) => Promise<void>,
  chunkBytes = JOIN_CHUNK_BYTES,
): Promise<void> {
  await write(plan.head);
  for (const [i, { dataOffset, ranges }] of plan.copies.entries())
    for (const range of ranges)
      for (let done = 0; done < range.length; done += chunkBytes) {
        const length = Math.min(chunkBytes, range.length - done);
        const bytes = await inputs[i]!.read(dataOffset + range.offset + done, length);
        if (bytes.length !== length) throw new Error(`input ${i} ended early`);
        await write(bytes);
      }
}
