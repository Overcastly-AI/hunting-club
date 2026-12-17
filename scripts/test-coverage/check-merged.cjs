// Gates the workspaces with a DynamoDB Local suite (coverage.cjs DB_SUITE_WORKSPACES) on their
// unit and DynamoDB Local coverage merged (summary.cjs), against floors.json: the workspace floors
// and each file's own floors under `files`. Their unit runs alone have no threshold, so this is
// their gate; CI's club-data job runs it after both suites:
//   npm test -w <workspace> -- --coverage
//   npm run test:db -w <workspace> -- --coverage
//   node scripts/test-coverage/check-merged.cjs
const { join } = require('node:path');
const { DB_SUITE_WORKSPACES, REPO_ROOT } = require('./coverage.cjs');
const FLOORS = require('./floors.json');
const { METRICS, measure, workspaceSummary } = require('./summary.cjs');

/** One line per metric under its floor. */
function shortfalls(name, summary, floors) {
  const measured = measure(summary);
  return METRICS.filter((metric) => measured[metric] < floors[metric]).map(
    (metric) => `${name}: ${metric} ${measured[metric]}% is under its floor of ${floors[metric]}%`,
  );
}

const failures = DB_SUITE_WORKSPACES.flatMap((workspace) => {
  const summary = workspaceSummary(workspace);
  if (!summary) return [`${workspace}: run its unit and DynamoDB Local suites with --coverage`];
  const { files = {}, ...floors } = FLOORS[workspace];
  console.log(`${workspace} (unit + DynamoDB Local): ${JSON.stringify(measure(summary.total))}`);
  return [
    ...shortfalls(workspace, summary.total, floors),
    ...Object.entries(files).flatMap(([path, fileFloors]) => {
      const fileSummary = summary[join(REPO_ROOT, workspace, path)];
      if (!fileSummary) return [`${workspace}/${path}: not in the coverage`];
      return shortfalls(`${workspace}/${path}`, fileSummary, fileFloors);
    }),
  ];
});

for (const failure of failures) console.error(failure);
process.exitCode = failures.length > 0 ? 1 : 0;
