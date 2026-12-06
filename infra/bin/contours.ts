// The contour build (infra/src/contours/plan.ts has the plan). Needs GDAL (gdal-bin) and
// tippecanoe, from apt on Ubuntu 24.04; run from infra/:
//
//   node ../scripts/run-ts.mjs bin/contours.ts plan  --regions alabama,dev-clubs --shards 4
//   node ../scripts/run-ts.mjs bin/contours.ts build --regions alabama,dev-clubs --shard 0/4 \
//     --work /tmp/contours --out shard-0.pmtiles
//   node ../scripts/run-ts.mjs bin/contours.ts join  --out contours.pmtiles shard-*.pmtiles
//   node ../scripts/run-ts.mjs bin/contours.ts verify --file contours.pmtiles [--at lon,lat]
//   node ../scripts/run-ts.mjs bin/contours.ts target [env] [version]  # bucket, key, upload role
//
// The Contours workflow (.github/workflows/contours.yml) runs exactly these.
import { execFileSync } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  openSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { openPmtiles, TILE_TYPE } from '@huntclub/pmtiles';
import { CONTOURS, contourArchiveKey, MAP_PACK_OBJECT, tileUrl, tileXY } from '@huntclub/shared';
import { contoursUploadRoleName, getEnvConfig, tileBucketName } from '../config';
import {
  CELL_FILES,
  CONTOUR_BANDS,
  cellCommands,
  cellTiles,
  contourFeature,
  demTileFile,
  feetVrt,
  mosaicVrt,
  regionCells,
  shardCells,
  tileJoinArgs,
  tippecanoeArgs,
  type Cell,
} from '../src/contours/plan';

/** `--name value` from the arguments. */
function option(args: string[], name: string, fallback?: string): string {
  const at = args.indexOf(`--${name}`);
  const value = at >= 0 ? args[at + 1] : fallback;
  if (value === undefined) throw new Error(`--${name} is required`);
  return value;
}

const run = (command: string, args: string[], cwd?: string) =>
  execFileSync(command, args, { cwd, stdio: 'inherit' });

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
        batches[i]!.length ? appendFile(file, batches[i]!.join('\n') + '\n') : undefined,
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

async function main() {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case 'plan': {
      const cells = regionCells(option(args, 'regions').split(','));
      const shards = Math.max(1, Math.min(Number(option(args, 'shards', '1')), cells.length));
      console.log(
        JSON.stringify({
          cells: cells.length,
          shards: Array.from({ length: shards }, (_, i) => `${i}/${shards}`),
        }),
      );
      return;
    }
    case 'build': {
      const [index, count] = option(args, 'shard', '0/1').split('/').map(Number);
      // --cells keeps only these cells (a quick check of one place, e.g. CI's).
      const only = args.includes('--cells') ? option(args, 'cells').split(',') : null;
      const cells = shardCells(
        regionCells(option(args, 'regions').split(',')),
        index!,
        count!,
      ).filter((cell) => !only || only.includes(cell.id));
      const work = option(args, 'work');
      const out = option(args, 'out');
      mkdirSync(work, { recursive: true });
      // Each cell is tiled on its own and its lines deleted, so the disk holds one cell's lines
      // at a time (a steep cell's are about 400 MB) and the cells' archives; then they are joined.
      const archives: string[] = [];
      for (const [i, cell] of cells.entries()) {
        const started = Date.now();
        const bandFiles = CONTOUR_BANDS.map((b) =>
          join(work, `${cell.id}-band-${b.from}.geojsonl`),
        );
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
        if (joinArchives(tiled, archive)) archives.push(archive);
        for (const f of tiled) rmSync(f, { force: true });
        console.log(
          `cell ${cell.id} (${i + 1}/${cells.length}): ${n} lines, ${Math.round((Date.now() - started) / 1000)} s`,
        );
      }
      // A shard of sea and coast only has no lines, and no archive (join skips it).
      if (!joinArchives(archives, out)) console.log('no contour lines in these cells: no archive');
      for (const f of archives) rmSync(f, { force: true });
      return;
    }
    case 'join': {
      const out = option(args, 'out');
      const inputs = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
      if (!joinArchives(inputs, out)) throw new Error('nothing to join');
      return;
    }
    case 'verify': {
      // An archive the style and the pack builder can read: vector, the zooms, a line at --at.
      const file = option(args, 'file');
      const [lon, lat] = option(args, 'at', '-85.8086,33.4853').split(',').map(Number);
      const fd = openSync(file, 'r');
      const archive = await openPmtiles(async (offset, length) => {
        const bytes = new Uint8Array(length);
        return bytes.subarray(0, readSync(fd, bytes, 0, length, offset));
      });
      const { header } = archive;
      const at = tileXY(lon!, lat!, CONTOURS.maxTileZoom);
      const tile = await archive.getTile(CONTOURS.maxTileZoom, at.x, at.y);
      const problems = [
        header.tileType !== TILE_TYPE.mvt && 'not vector tiles',
        header.minZoom !== CONTOURS.minTileZoom && `min zoom ${header.minZoom}`,
        header.maxZoom !== CONTOURS.maxTileZoom && `max zoom ${header.maxZoom}`,
        !tile && `no tile at ${lon},${lat}`,
        tile && !Buffer.from(tile).includes(CONTOURS.sourceLayer) && 'no contour layer',
      ].filter(Boolean);
      console.log(
        `${file}: zooms ${header.minZoom}-${header.maxZoom}, ${tile?.length ?? 0} bytes at ${lon},${lat}`,
      );
      if (problems.length) throw new Error(`not a contour archive: ${problems.join('; ')}`);
      return;
    }
    case 'target': {
      // For the workflow's $GITHUB_OUTPUT: where a build goes and who may put it there.
      // A new build goes up under a new version first; CONTOURS.version then moves to it.
      const config = getEnvConfig(args[0] || undefined);
      const version = args[1] || CONTOURS.version;
      console.log(`bucket=${tileBucketName(config)}`);
      console.log(`key=${contourArchiveKey(version)}`);
      console.log(`version=${version}`);
      console.log(`role=arn:aws:iam::${config.account}:role/${contoursUploadRoleName(config)}`);
      console.log(`content_type=${MAP_PACK_OBJECT.contentType}`);
      console.log(`cache_control=${MAP_PACK_OBJECT.cacheControl}`);
      return;
    }
    default:
      throw new Error('usage: contours.ts plan|build|join|verify|target (see the file header)');
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
