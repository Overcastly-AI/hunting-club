/**
 * A minimal PMTiles v3 reader (format.ts has the layout) for the archives writer.ts builds:
 * reads the header and root directory in one request, follows leaf directories, and returns
 * a tile's bytes (gunzipped where the archive stores them gzipped). Runs anywhere with fetch and DecompressionStream (browsers, Node 18+): the
 * web admin draws a club's own map pack from its own origin with it. No dependency.
 */
import {
  COMPRESSION,
  E7,
  type Entry,
  HEADER_BYTES,
  HEADER_FIELD as F,
  ROOT_SECTION_BYTES,
  signatureProblem,
  type TileType,
  zxyToTileId,
} from './format';

export { TILE_TYPE, type TileType } from './format';

/** Reads `length` bytes at `offset` (fewer only at the end of the archive). */
export type RangeReader = (offset: number, length: number) => Promise<Uint8Array>;
/** Decompresses gzip. */
export type Gunzip = (bytes: Uint8Array) => Promise<Uint8Array>;

export interface PmtilesHeader {
  rootOffset: number;
  rootLength: number;
  metadataOffset: number;
  metadataLength: number;
  leavesOffset: number;
  leavesLength: number;
  dataOffset: number;
  dataLength: number;
  internalCompression: number;
  tileCompression: number;
  tileType: TileType;
  minZoom: number;
  maxZoom: number;
  /** [west, south, east, north] in degrees. */
  bounds: [number, number, number, number];
}

/** Not a PMTiles v3 archive this reader understands. */
export class PmtilesFormatError extends Error {}

/** No archive at the URL (a 404): not there yet, as against unreachable or failing. */
export class PmtilesMissingError extends Error {}

export function parseHeader(bytes: Uint8Array): PmtilesHeader {
  if (bytes.length < HEADER_BYTES) throw new PmtilesFormatError('archive is too short');
  const problem = signatureProblem(bytes);
  if (problem) throw new PmtilesFormatError(problem);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u64 = (at: number) => Number(view.getBigUint64(at, true));
  const deg = (at: number) => view.getInt32(at, true) / E7;
  return {
    rootOffset: u64(F.rootOffset),
    rootLength: u64(F.rootLength),
    metadataOffset: u64(F.metadataOffset),
    metadataLength: u64(F.metadataLength),
    leavesOffset: u64(F.leavesOffset),
    leavesLength: u64(F.leavesLength),
    dataOffset: u64(F.dataOffset),
    dataLength: u64(F.dataLength),
    internalCompression: view.getUint8(F.internalCompression),
    tileCompression: view.getUint8(F.tileCompression),
    tileType: view.getUint8(F.tileType) as TileType,
    minZoom: view.getUint8(F.minZoom),
    maxZoom: view.getUint8(F.maxZoom),
    bounds: [deg(F.west), deg(F.south), deg(F.east), deg(F.north)],
  };
}

/** Directory deserialization (spec §4): the inverse of the writer's serializeDirectory. */
export function parseDirectory(bytes: Uint8Array): Entry[] {
  let at = 0;
  const varint = () => {
    let value = 0;
    let scale = 1;
    for (;;) {
      const byte = bytes[at++];
      if (byte === undefined) throw new PmtilesFormatError('directory ends mid-number');
      value += (byte & 0x7f) * scale;
      if (byte < 0x80) return value;
      scale *= 0x80;
    }
  };
  const count = varint();
  const entries: Entry[] = Array.from({ length: count }, () => ({
    tileId: 0,
    offset: 0,
    length: 0,
    runLength: 0,
  }));
  let last = 0;
  for (const e of entries) e.tileId = last += varint();
  for (const e of entries) e.runLength = varint();
  for (const e of entries) e.length = varint();
  entries.forEach((e, i) => {
    const offset = varint();
    const prev = entries[i - 1];
    e.offset = offset === 0 && prev ? prev.offset + prev.length : offset - 1;
  });
  return entries;
}

/** The entry covering `tileId`: the last one starting at or before it. */
function findEntry(entries: readonly Entry[], tileId: number): Entry | undefined {
  let lo = 0;
  let hi = entries.length - 1;
  let found: Entry | undefined;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const entry = entries[mid]!;
    if (entry.tileId <= tileId) {
      found = entry;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/** gzip through the platform's DecompressionStream. */
export const streamGunzip: Gunzip = async (bytes) => {
  const body = new Response(bytes as Uint8Array<ArrayBuffer>).body!;
  return new Uint8Array(
    await new Response(body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  );
};

/**
 * How long one HTTP read may take, its body read in full, before it is abandoned: a range read
 * here, and a USGS tile in the map-pack builder (@huntclub/api). Without it a server that stops
 * answering holds the read (and a map-pack build, for the Lambda's whole 900 s) until the
 * platform gives up.
 */
export const FETCH_TIMEOUT_MS = 30_000;

/**
 * Ranges of a file over HTTP (the archive is served as is, e.g. by CloudFront from S3). Only a
 * 206 is an answer: a server that ignores Range sends the whole file (hundreds of MB for the
 * contours), which is never read, so it fails like any other status. A missing file (404) fails
 * with PmtilesMissingError, any other status with a plain Error, and a read with no answer
 * within `timeoutMs` with the fetch's TimeoutError.
 */
export function fetchRangeReader(
  url: string,
  fetchBytes: typeof fetch = (input, init) => fetch(input, init),
  timeoutMs: number = FETCH_TIMEOUT_MS,
): RangeReader {
  return async (offset, length) => {
    const response = await fetchBytes(url, {
      headers: { range: `bytes=${offset}-${offset + length - 1}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 404)
      throw new PmtilesMissingError(`map pack request failed (${response.status})`);
    if (response.status !== 206) {
      await response.body?.cancel();
      throw new Error(`map pack request failed (${response.status})`);
    }
    return new Uint8Array(await response.arrayBuffer());
  };
}

export interface PmtilesArchive {
  header: PmtilesHeader;
  /** The tile's bytes (decompressed), or null when the archive has no tile there. */
  getTile(z: number, x: number, y: number): Promise<Uint8Array | null>;
}

/** An archive's header and root directory, and how its directories are read. */
async function openParts(read: RangeReader, gunzip: Gunzip) {
  const first = await read(0, ROOT_SECTION_BYTES);
  const header = parseHeader(first);
  if (
    header.internalCompression !== COMPRESSION.none &&
    header.internalCompression !== COMPRESSION.gzip
  )
    throw new PmtilesFormatError('unsupported directory compression');
  if (header.tileCompression !== COMPRESSION.none && header.tileCompression !== COMPRESSION.gzip)
    throw new PmtilesFormatError('unsupported tile compression');
  const inflate = (bytes: Uint8Array) =>
    header.internalCompression === COMPRESSION.gzip ? gunzip(bytes) : Promise.resolve(bytes);
  const directory = async (bytes: Uint8Array) => parseDirectory(await inflate(bytes));
  const rootEnd = header.rootOffset + header.rootLength;
  const root = await directory(
    rootEnd <= first.length
      ? first.subarray(header.rootOffset, rootEnd)
      : await read(header.rootOffset, header.rootLength),
  );
  return { header, root, inflate, directory };
}

/** Opens an archive: one read for the header and root directory, more only for leaves and tiles. */
export async function openPmtiles(
  read: RangeReader,
  options: { gunzip?: Gunzip } = {},
): Promise<PmtilesArchive> {
  const gunzip = options.gunzip ?? streamGunzip;
  const { header, root, directory } = await openParts(read, gunzip);
  // Vector tiles (tippecanoe's contours) are stored gzipped; getTile hands them back plain.
  const inflateTile = (bytes: Uint8Array) =>
    header.tileCompression === COMPRESSION.gzip ? gunzip(bytes) : Promise.resolve(bytes);

  const leaves = new Map<number, Promise<Entry[]>>();
  const leaf = (entry: Entry) => {
    let cached = leaves.get(entry.offset);
    if (!cached) {
      cached = read(header.leavesOffset + entry.offset, entry.length).then(directory);
      leaves.set(entry.offset, cached);
    }
    return cached;
  };

  return {
    header,
    async getTile(z, x, y) {
      const tileId = zxyToTileId(z, x, y);
      let entries = root;
      // The writer nests one level of leaves; the spec allows more.
      for (let depth = 0; depth < 4; depth++) {
        const entry = findEntry(entries, tileId);
        if (!entry) return null;
        if (entry.runLength > 0) {
          if (tileId >= entry.tileId + entry.runLength) return null;
          return inflateTile(await read(header.dataOffset + entry.offset, entry.length));
        }
        entries = await leaf(entry);
      }
      throw new PmtilesFormatError('directories nest too deep');
    },
  };
}

/** What a join reads of each archive: its header, every tile entry and its JSON metadata. */
export interface PmtilesIndex {
  header: PmtilesHeader;
  /** Every run of tiles (runLength > 0), leaves followed, in tile id order. */
  entries: Entry[];
  metadata: Record<string, unknown>;
}

/** An archive's whole index: the header, every directory (each leaf read once) and the metadata. */
export async function readPmtilesIndex(
  read: RangeReader,
  options: { gunzip?: Gunzip } = {},
): Promise<PmtilesIndex> {
  const { header, root, inflate, directory } = await openParts(
    read,
    options.gunzip ?? streamGunzip,
  );
  const entries: Entry[] = [];
  const walk = async (list: readonly Entry[], depth: number): Promise<void> => {
    if (depth > 4) throw new PmtilesFormatError('directories nest too deep');
    for (const entry of list) {
      if (entry.runLength > 0) entries.push(entry);
      else
        await walk(
          await directory(await read(header.leavesOffset + entry.offset, entry.length)),
          depth + 1,
        );
    }
  };
  await walk(root, 0);
  const metadata = header.metadataLength
    ? (JSON.parse(
        new TextDecoder().decode(
          await inflate(await read(header.metadataOffset, header.metadataLength)),
        ),
      ) as Record<string, unknown>)
    : {};
  return { header, entries, metadata };
}
