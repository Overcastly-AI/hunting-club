// A workspace's coverage summary, in the shape of istanbul's coverage-summary.json ({ total, and
// one entry per absolute file path }, each { lines, branches, functions, statements } of
// { total, covered }). A workspace with a DynamoDB Local suite (coverage.cjs DB_SUITE_WORKSPACES)
// is summarized from its unit and DynamoDB Local runs merged: the two coverage-final.json files
// are added hit for hit, as istanbul-lib-coverage's FileCoverage.merge and toSummary do (same
// location keys, lines from each statement's start line). Used by ratchet.cjs and check-merged.cjs.
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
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

const locationKey = (loc) => JSON.stringify([loc.start, loc.end]);

/** Hits of one map (statements, functions or branches) of two runs, matched by location. */
function mergeHits(hitsA, mapA, hitsB, mapB, locOf) {
  const hits = structuredClone(hitsA);
  const map = { ...mapA };
  const indexByKey = new Map(
    Object.entries(mapA).map(([id, entry]) => [locationKey(locOf(entry)), id]),
  );
  let next = Object.keys(mapA).length;
  for (const [idB, entry] of Object.entries(mapB)) {
    const id = indexByKey.get(locationKey(locOf(entry)));
    if (id === undefined) {
      map[next] = entry;
      hits[next] = structuredClone(hitsB[idB]);
      next += 1;
    } else if (Array.isArray(hits[id])) {
      hits[id] = hits[id].map((count, i) => count + (hitsB[idB][i] ?? 0));
    } else {
      hits[id] += hitsB[idB];
    }
  }
  return [hits, map];
}

function mergeFile(a, b) {
  const [s, statementMap] = mergeHits(a.s, a.statementMap, b.s, b.statementMap, (st) => st);
  const [f, fnMap] = mergeHits(a.f, a.fnMap, b.f, b.fnMap, (fn) => fn.loc);
  const [branches, branchMap] = mergeHits(
    a.b,
    a.branchMap,
    b.b,
    b.branchMap,
    (br) => br.locations[0],
  );
  return { ...a, s, statementMap, f, fnMap, b: branches, branchMap };
}

/** Two coverage-final.json maps as one: files in either, hits added where both have a file. */
function mergeCoverage(a, b) {
  const merged = { ...a };
  for (const [path, file] of Object.entries(b)) {
    merged[path] = merged[path] ? mergeFile(merged[path], file) : file;
  }
  return merged;
}

const count = (values) => ({ total: values.length, covered: values.filter((n) => n > 0).length });

/** One file's totals, as istanbul's FileCoverage.toSummary counts them. */
function summarizeFile({ s, statementMap, f, b }) {
  const lineHits = {};
  for (const [id, hits] of Object.entries(s)) {
    const { line } = statementMap[id].start;
    lineHits[line] = Math.max(lineHits[line] ?? 0, hits);
  }
  return {
    lines: count(Object.values(lineHits)),
    branches: count(Object.values(b).flat()),
    functions: count(Object.values(f)),
    statements: count(Object.values(s)),
  };
}

function summarize(coverage) {
  const total = Object.fromEntries(METRICS.map((metric) => [metric, { total: 0, covered: 0 }]));
  const summary = { total };
  for (const [path, file] of Object.entries(coverage)) {
    summary[path] = summarizeFile(file);
    for (const metric of METRICS) {
      total[metric].total += summary[path][metric].total;
      total[metric].covered += summary[path][metric].covered;
    }
  }
  return summary;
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
  return unit && db ? summarize(mergeCoverage(unit, db)) : undefined;
}

module.exports = { METRICS, measure, workspaceSummary };
