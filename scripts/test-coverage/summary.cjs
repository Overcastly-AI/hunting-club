// A workspace's coverage summary, in the shape of istanbul's coverage-summary.json ({ total, and
// one entry per absolute file path }, each { lines, branches, functions, statements } of
// { total, covered, skipped, pct }). A workspace with a DynamoDB Local suite (coverage.cjs
// DB_SUITE_WORKSPACES) is summarized from its unit and DynamoDB Local runs merged by
// istanbul-lib-coverage itself (the library Jest's reporters use), so the merged numbers count
// exactly as a Jest coverage-summary.json would. Used by ratchet.cjs and check-merged.cjs.
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createCoverageMap } = require('istanbul-lib-coverage');
const { DB_COVERAGE_DIR, DB_SUITE_WORKSPACES, REPO_ROOT } = require('./coverage.cjs');

const METRICS = ['lines', 'branches', 'functions', 'statements'];

/** Whole-percent coverage of one summary, per metric (nothing to cover is 100). */
function measure(summary) {
  return Object.fromEntries(
    METRICS.map((metric) => {
      const { total, covered } = summary[metric];
      return [metric, total === 0 ? 100 : Math.floor((covered / total) * 100)];
    }),
  );
}

/** Two coverage-final.json maps merged (into `unit`), summarized per file and in total. */
function mergedSummary(unit, db) {
  const map = createCoverageMap(unit);
  map.merge(db);
  return {
    total: map.getCoverageSummary().toJSON(),
    ...Object.fromEntries(
      map.files().map((path) => [path, map.fileCoverageFor(path).toSummary().toJSON()]),
    ),
  };
}

const readJson = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined);

/**
 * The coverage summary of `workspace` (its folder from the repo root), or undefined while a run it
 * needs has not written its coverage yet.
 */
function workspaceSummary(workspace) {
  const dir = join(REPO_ROOT, workspace);
  if (!DB_SUITE_WORKSPACES.includes(workspace)) {
    return readJson(join(dir, 'coverage', 'coverage-summary.json'));
  }
  const unit = readJson(join(dir, 'coverage', 'coverage-final.json'));
  const db = readJson(join(dir, DB_COVERAGE_DIR, 'coverage-final.json'));
  return unit && db ? mergedSummary(unit, db) : undefined;
}

module.exports = { METRICS, measure, mergedSummary, workspaceSummary };
