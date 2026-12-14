// The public land build (infra/src/publicLand/plan.ts has the plan). Needs GDAL (gdal-bin) and
// tippecanoe, from apt on Ubuntu 24.04; run from infra/. The regions are the coverage's
// (TILE_COVERAGE in @huntclub/shared) unless --regions names others:
//
//   node ../scripts/run-ts.mjs bin/public-land.ts status   # build=true when not up yet
//   node ../scripts/run-ts.mjs bin/public-land.ts build --work /tmp/public-land \
//     --out public-land.pmtiles [--regions alabama] [--within w,s,e,n]
//   node ../scripts/run-ts.mjs bin/public-land.ts verify --file public-land.pmtiles|URL [--at lon,lat]
//   node ../scripts/run-ts.mjs bin/public-land.ts target [env]  # bucket, key, upload role
//
// PUBLIC_LAND_CLEAN=1 deletes each state's zip once it is read (a national build's 2.7 GB of zips
// would crowd the runner's disk). The Public land workflow (.github/workflows/public-land.yml)
// runs exactly these.
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  PUBLIC_LAND,
  PUBLIC_LAND_ARCHIVE,
  STYLE_TILES,
  TILE_COVERAGE,
  type Bounds,
} from '@huntclub/shared';
import {
  ogrArgs,
  padusStateUrl,
  stateExtracts,
  stateFiles,
  tippecanoeArgs,
} from '../src/publicLand/plan';
import {
  archiveStatus,
  CHECK_AT,
  option,
  run,
  uploadTarget,
  verifyArchive,
} from '../src/tileBuild/cli';

/** Downloads a state's zip (kept: a rerun skips it), 3 tries. */
function download(state: string, work: string) {
  const zip = join(work, stateFiles(state).zip);
  if (existsSync(zip) && statSync(zip).size > 0) return;
  run('curl', ['-fsSL', '--retry', '3', '-o', zip, padusStateUrl(state)]);
}

/** The intersection of two bounds (a quick check of one place, e.g. CI's). */
const within = (a: Bounds, b: Bounds): Bounds => [
  Math.max(a[0], b[0]),
  Math.max(a[1], b[1]),
  Math.min(a[2], b[2]),
  Math.min(a[3], b[3]),
];

/** build --work <dir> --out <file> [--regions a,b] [--within w,s,e,n]: the archive of the regions. */
function build(args: string[]) {
  const work = option(args, 'work');
  const out = option(args, 'out');
  // --within w,s,e,n keeps only that box of the regions.
  const box = args.includes('--within')
    ? (option(args, 'within').split(',').map(Number) as Bounds)
    : null;
  mkdirSync(work, { recursive: true });
  const inputs: string[] = [];
  const regions = args.includes('--regions')
    ? option(args, 'regions').split(',')
    : TILE_COVERAGE.regions;
  for (const extract of stateExtracts(regions)) {
    const started = Date.now();
    const part = box ? { ...extract, bounds: within(extract.bounds, box) } : extract;
    if (part.bounds[0] >= part.bounds[2] || part.bounds[1] >= part.bounds[3]) continue;
    download(part.state, work);
    const geojson = join(work, stateFiles(part.state).geojson);
    rmSync(geojson, { force: true });
    run('ogr2ogr', ogrArgs(part), work);
    if (process.env.PUBLIC_LAND_CLEAN === '1') rmSync(join(work, stateFiles(part.state).zip));
    inputs.push(geojson);
    console.log(`${part.state}: ${Math.round((Date.now() - started) / 1000)} s`);
  }
  if (inputs.length === 0) throw new Error('no state within the regions');
  run('tippecanoe', tippecanoeArgs(inputs, out));
  console.log(`${out}: ${statSync(out).size} bytes`);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case 'status': {
      // For the workflow's $GITHUB_OUTPUT: build=true when the coverage's archive is not up.
      console.log(await archiveStatus(PUBLIC_LAND_ARCHIVE));
      return;
    }
    case 'build': {
      build(args);
      return;
    }
    case 'verify': {
      // An archive the style and the pack builder can read: vector, the zooms, a parcel at --at.
      await verifyArchive(
        option(args, 'file'),
        STYLE_TILES.publicLand,
        PUBLIC_LAND.sourceLayer,
        option(args, 'at', CHECK_AT),
        console.log,
      );
      return;
    }
    case 'target': {
      // For the workflow's $GITHUB_OUTPUT: where the build goes and who may put it there.
      console.log(uploadTarget(PUBLIC_LAND_ARCHIVE, args[0]));
      return;
    }
    default:
      throw new Error('usage: public-land.ts status|build|verify|target (see the file header)');
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
