// Raises the floors in floors.json to the measured coverage, rounded down to a whole percent.
// Floors only go up: a lower measurement leaves a floor where it is. A critical file gets its own
// floors once it is listed under its workspace's `files` (start it at 0).
// Run after `npm run test:coverage` (which writes <workspace>/coverage/) and, for the workspaces
// with a DynamoDB Local suite, `npm run test:db -w <workspace> -- --coverage` (coverage-db/), whose
// floors are their merged numbers (summary.cjs):
//   node scripts/test-coverage/ratchet.cjs
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { REPO_ROOT } = require('./coverage.cjs');
const { METRICS, measure, workspaceSummary } = require('./summary.cjs');

const FLOORS_FILE = join(__dirname, 'floors.json');

function raise(floors, measured) {
  for (const metric of METRICS) floors[metric] = Math.max(floors[metric], measured[metric]);
}

const allFloors = JSON.parse(readFileSync(FLOORS_FILE, 'utf8'));
for (const [workspace, floors] of Object.entries(allFloors)) {
  const summary = workspaceSummary(workspace);
  if (!summary) {
    console.log(`${workspace}: no coverage summary, floors kept`);
    continue;
  }
  const { total, ...byFile } = summary;
  for (const [path, fileFloors] of Object.entries(floors.files ?? {})) {
    const summary = byFile[join(REPO_ROOT, workspace, path)];
    if (!summary) throw new Error(`${workspace}/${path} is not in the coverage summary`);
    raise(fileFloors, measure(summary));
  }
  raise(floors, measure(total));
  console.log(`${workspace}: ${JSON.stringify(floors)}`);
}

writeFileSync(FLOORS_FILE, `${JSON.stringify(allFloors, null, 2)}\n`);
