// The contour build (infra/src/contours/plan.ts has the plan). Needs GDAL (gdal-bin) and
// tippecanoe, from apt on Ubuntu 24.04; run from infra/. The regions are the coverage's
// (TILE_COVERAGE in @huntclub/shared) unless --regions names others:
//
//   node ../scripts/run-ts.mjs bin/contours.ts status          # build=true when not up yet
//   node ../scripts/run-ts.mjs bin/contours.ts plan            # the blocks, one job each
//   node ../scripts/run-ts.mjs bin/contours.ts build --block 6-16-25 \
//     --work /tmp/contours --out 6-16-25.pmtiles [--regions alabama] [--cells -172_66]
//   node ../scripts/run-ts.mjs bin/contours.ts join --out contours.pmtiles|- 6-16-25.pmtiles ...
//   node ../scripts/run-ts.mjs bin/contours.ts verify --file contours.pmtiles|URL [--at lon,lat]
//   node ../scripts/run-ts.mjs bin/contours.ts target [env]    # bucket, key, upload role
//
// Each block's archive is named by its block (`<block>.pmtiles`, or a URL to one): the join
// keeps each one's own tiles. The Contours workflow (.github/workflows/contours.yml) runs
// exactly these.
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Writable } from 'node:stream';
import { planJoin, writeJoin } from '@huntclub/pmtiles';
import { CONTOUR_ARCHIVE, CONTOURS, STYLE_TILES, tileUrl } from '@huntclub/shared';
import {
  blockCells,
  blockOwns,
  blocksOf,
  coverageCells,
  parseBlock,
  regionCells,
  type Cell,
} from '../src/contours/grid';
import {
  CELL_FILES,
  CONTOUR_ARCHIVE_NAME,
  CONTOUR_BANDS,
  cellCommands,
  cellTiles,
  contourFeature,
  demTileFile,
  feetVrt,
  mosaicVrt,
  tileJoinArgs,
  tippecanoeArgs,
} from '../src/contours/plan';
import {
  archiveReader,
  archiveStatus,
  CHECK_AT,
  option,
  run,
  uploadTarget,
  verifyArchive,
} from '../src/tileBuild/cli';

/** Archives joined into `out` (one alone is copied); false: there were none. */
function joinArchives(inputs: readonly string[], out: string): boolean {
  if (inputs.length === 0) return false;
  if (inputs.length === 1) run('cp', [inputs[0]!, out]);
  else run('tile-join', tileJoinArgs(inputs, out));
  return true;
}

/** Downloads the tiles a cell reads (16 at a time, 3 tries each); returns which it has. */
async function download(cell: Cell, folder: string): Promise<Set<string>> {
  const range = cellTiles(cell);
  const todo: [number, number][] = [];
  for (let x = range.minX; x <= range.maxX; x++)
    for (let y = range.minY; y <= range.maxY; y++) todo.push([x, y]);
  const have = new Set<string>();
  const worker = async () => {
    for (let next = todo.shift(); next; next = todo.shift()) {
      const [x, y] = next;
      const file = join(folder, demTileFile(range.z, x, y));
      if (!existsSync(file)) {
        for (let attempt = 1; ; attempt++) {
          const response = await fetch(tileUrl('dem', range.z, x, y)).catch(() => null);
          if (response?.status === 404) break;
          if (response?.ok) {
            writeFileSync(file, new Uint8Array(await response.arrayBuffer()));
            break;
          }
          if (attempt >= 3) throw new Error(`elevation tile ${range.z}/${x}/${y} failed`);
          await new Promise((r) => setTimeout(r, 1000 * attempt));
        }
      }
      if (existsSync(file)) have.add(`${x}/${y}`);
    }
  };
  await Promise.all(Array.from({ length: 16 }, worker));
  return have;
}

/** One cell's lines, appended to each band's file that keeps them; returns how many. */
async function buildCell(cell: Cell, work: string, bands: readonly string[]): Promise<number> {
  const folder = join(work, cell.id);
  mkdirSync(folder, { recursive: true });
  const have = await download(cell, folder);
  const range = cellTiles(cell);
  writeFileSync(
    join(folder, CELL_FILES.mosaic),
    mosaicVrt(range, (x, y) => have.has(`${x}/${y}`)),
  );
  writeFileSync(join(folder, CELL_FILES.feet), feetVrt(range));
  for (const f of [CELL_FILES.rgb, CELL_FILES.lines, CELL_FILES.geojson])
    rmSync(join(folder, f), { force: true });
  for (const [command, args] of cellCommands(cell)) run(command, args, folder);
  let count = 0;
  let batches: string[][] = bands.map(() => []);
  const flush = async () => {
    await Promise.all(
      bands.map((file, i) =>
        batches[i]!.length ? appendFile(file, batches[i]!.join('\n') + '\n') : Promise.resolve(),
      ),
    );
    batches = bands.map(() => []);
  };
  for await (const line of createInterface({
    input: createReadStream(join(folder, CELL_FILES.geojson)),
  })) {
    const feature = line.trim() ? contourFeature(line) : null;
    if (!feature) continue;
    CONTOUR_BANDS.forEach((band, i) => {
      if (band.from >= feature.minZoom) batches[i]!.push(feature.json);
    });
    if (++count % 1000 === 0) await flush();
  }
  await flush();
  // Keep the downloads (a rerun skips them) unless asked to save the disk.
  if (process.env.CONTOURS_CLEAN === '1') rmSync(folder, { recursive: true, force: true });
  else
    for (const f of [CELL_FILES.rgb, CELL_FILES.lines, CELL_FILES.geojson])
      rmSync(join(folder, f), { force: true });
  return count;
}

/** The cells: --regions' (comma-separated), else the coverage's. */
const cellsFor = (args: string[]): Cell[] =>
  args.includes('--regions') ? regionCells(option(args, 'regions').split(',')) : coverageCells();

/** Writes to a stream, waiting while it is full. */
const writeTo = (out: Writable) => (bytes: Uint8Array) =>
  new Promise<void>((resolve, reject) =>
    out.write(bytes, (error) => (error ? reject(error) : resolve())),
  );

/** `plan`: the cells, the largest block's cell count and the blocks, as JSON. */
function plan(args: string[]): void {
  const cells = cellsFor(args);
  const blocks = blocksOf(cells);
  const sizes = blocks.map((block) => blockCells(cells, block).length);
  console.log(
    JSON.stringify({
      cells: cells.length,
      largest: Math.max(...sizes),
      blocks: blocks.map((block) => block.id),
    }),
  );
}

/**
 * One cell, tiled on its own and its lines deleted, so the disk holds one cell's lines at a time
 * (a steep cell's are about 400 MB). Returns its archive, or null when it has no lines.
 */
async function tileCell(cell: Cell, work: string): Promise<{ archive: string | null; n: number }> {
  const bandFiles = CONTOUR_BANDS.map((b) => join(work, `${cell.id}-band-${b.from}.geojsonl`));
  for (const f of bandFiles) rmSync(f, { force: true });
  const n = await buildCell(cell, work, bandFiles);
  const tiled = CONTOUR_BANDS.flatMap((band, b) => {
    const lines = bandFiles[b]!;
    if (!existsSync(lines) || statSync(lines).size === 0) return [];
    const file = join(work, `${cell.id}-band-${band.from}.pmtiles`);
    run('tippecanoe', tippecanoeArgs(lines, file, band));
    rmSync(lines);
    return [file];
  });
  const archive = join(work, `${cell.id}.pmtiles`);
  const joined = joinArchives(tiled, archive);
  for (const f of tiled) rmSync(f, { force: true });
  return { archive: joined ? archive : null, n };
}

/**
 * `build`: --block builds the cells that touch it; --cells keeps only these (a quick check of one
 * place, e.g. CI's). The cells' archives are then joined.
 */
async function build(args: string[]): Promise<void> {
  const block = args.includes('--block') ? parseBlock(option(args, 'block')) : null;
  const only = args.includes('--cells') ? option(args, 'cells').split(',') : null;
  const all = cellsFor(args);
  const cells = (block ? blockCells(all, block) : all).filter(
    (cell) => !only || only.includes(cell.id),
  );
  const work = option(args, 'work');
  const out = option(args, 'out');
  mkdirSync(work, { recursive: true });
  const archives: string[] = [];
  for (const [i, cell] of cells.entries()) {
    const started = Date.now();
    const { archive, n } = await tileCell(cell, work);
    if (archive) archives.push(archive);
    console.log(
      `cell ${cell.id} (${i + 1}/${cells.length}): ${n} lines, ${Math.round((Date.now() - started) / 1000)} s`,
    );
  }
  // A block of sea and coast only has no lines, and no archive (the join skips it).
  if (!joinArchives(archives, out)) console.log('no contour lines in these cells: no archive');
  for (const f of archives) rmSync(f, { force: true });
}

/**
 * `join`: each block's own tiles, streamed: inputs by range (files or URLs), the output to a file
 * or, with `--out -`, to stdout (a pipe to `aws s3 cp -`). Its size goes to --size-file.
 */
async function joinBlocks(args: string[]): Promise<void> {
  const out = option(args, 'out');
  const inputs = args.filter(
    (a, i) => !a.startsWith('--') && !['--out', '--size-file'].includes(args[i - 1]!),
  );
  const readers = inputs.map(archiveReader);
  const joinInputs = inputs.map((input, i) => {
    const block = parseBlock(basename(input.replace(/\?.*$/, ''), '.pmtiles'));
    return { read: readers[i]![0], owns: blockOwns.bind(null, block) };
  });
  const plan = await planJoin(joinInputs, { metadata: CONTOUR_ARCHIVE_NAME });
  // Logs go to stderr: stdout may be the archive.
  console.error(`${inputs.length} blocks, ${plan.tiles} tiles, ${plan.size} bytes`);
  if (args.includes('--size-file')) writeFileSync(option(args, 'size-file'), String(plan.size));
  const stream = out === '-' ? process.stdout : createWriteStream(out);
  await writeJoin(plan, joinInputs, writeTo(stream));
  if (stream !== process.stdout)
    await new Promise<void>((resolve, reject) => {
      stream.once('error', reject);
      stream.end(() => resolve());
    });
  for (const [, close] of readers) close();
}

/** The commands, by name (see the file header). */
const COMMANDS: Record<string, (args: string[]) => void | Promise<void>> = {
  // For the workflow's $GITHUB_OUTPUT: build=true when the coverage's archive is not up.
  status: async () => console.log(await archiveStatus(CONTOUR_ARCHIVE)),
  plan,
  build,
  join: joinBlocks,
  // An archive the style and the pack builder can read: vector, the zooms, a line at --at.
  verify: (args) =>
    verifyArchive(
      option(args, 'file'),
      STYLE_TILES.contours,
      CONTOURS.sourceLayer,
      option(args, 'at', CHECK_AT),
      console.log,
    ),
  // For the workflow's $GITHUB_OUTPUT: where the build goes and who may put it there.
  target: (args) => console.log(uploadTarget(CONTOUR_ARCHIVE, args[0])),
};

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const handler = command !== undefined && Object.hasOwn(COMMANDS, command) && COMMANDS[command];
  if (!handler)
    throw new Error(
      'usage: contours.ts status|plan|build|join|verify|target (see the file header)',
    );
  await handler(args);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
