// Raises the floors in floors.json to the measured coverage, rounded down to a whole percent.
// Floors only go up: a lower measurement leaves a floor where it is. A critical file gets its own
// floors once it is listed under its workspace's `files` (start it at 0).
// Run after `npm run test:coverage` (which writes <workspace>/coverage/coverage-summary.json):
//   node scripts/test-coverage/ratchet.cjs
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');

const REPO_ROOT = resolve(__dirname, '../..');
const FLOORS_FILE = join(__dirname, 'floors.json');
const METRICS = ['lines', 'branches', 'functions', 'statements'];

/** Whole-percent coverage of one istanbul summary, per metric (nothing to cover is 100). */
function measure(summary) {
  return Object.fromEntries(
    METRICS.map((metric) => {
      const { total, covered } = summary[metric];
      return [metric, total === 0 ? 100 : Math.floor((covered / total) * 100)];
    }),
  );
}

function raise(floors, measured) {
  for (const metric of METRICS) floors[metric] = Math.max(floors[metric], measured[metric]);
}

const allFloors = JSON.parse(readFileSync(FLOORS_FILE, 'utf8'));
for (const [workspace, floors] of Object.entries(allFloors)) {
  const summaryFile = join(REPO_ROOT, workspace, 'coverage', 'coverage-summary.json');
  if (!existsSync(summaryFile)) {
    console.log(`${workspace}: no coverage summary, floors kept`);
    continue;
  }
  const { total, ...byFile } = JSON.parse(readFileSync(summaryFile, 'utf8'));
  for (const [path, fileFloors] of Object.entries(floors.files ?? {})) {
    const summary = byFile[join(REPO_ROOT, workspace, path)];
    if (!summary) throw new Error(`${workspace}/${path} is not in the coverage summary`);
    raise(fileFloors, measure(summary));
  }
  raise(floors, measure(total));
  console.log(`${workspace}: ${JSON.stringify(floors)}`);
}

writeFileSync(FLOORS_FILE, `${JSON.stringify(allFloors, null, 2)}\n`);
