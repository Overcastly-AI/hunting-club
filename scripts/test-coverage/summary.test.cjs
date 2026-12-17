// summary.cjs's merge of a unit and a DynamoDB Local run (the backend coverage gate), over two tiny
// coverage-final.json fixtures that overlap on one file. The DynamoDB Local fixture numbers that
// file's statements in reverse order, so a merge by id instead of by location would show here.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { measure, mergedSummary } = require('./summary.cjs');
const UNIT = require('./fixtures/unit-coverage-final.json');
const DB = require('./fixtures/db-coverage-final.json');

const SHARED = '/workspace/src/shared.js';
const UNIT_ONLY = '/workspace/src/unitOnly.js';
const counts = (summary) =>
  Object.fromEntries(
    Object.entries(summary).map(([metric, { total, covered }]) => [metric, { total, covered }]),
  );

test('a file in both runs counts each location once, covered if either run hit it', () => {
  assert.deepEqual(counts(mergedSummary(UNIT, DB)[SHARED]), {
    lines: { total: 3, covered: 3 },
    statements: { total: 3, covered: 3 },
    functions: { total: 1, covered: 1 },
    branches: { total: 2, covered: 2 },
  });
});

test('a file in one run keeps its own counts, and the total adds up every file', () => {
  const summary = mergedSummary(UNIT, DB);
  assert.deepEqual(counts(summary[UNIT_ONLY]), {
    lines: { total: 2, covered: 1 },
    statements: { total: 2, covered: 1 },
    functions: { total: 0, covered: 0 },
    branches: { total: 0, covered: 0 },
  });
  assert.deepEqual(Object.keys(summary).sort(), [SHARED, UNIT_ONLY, 'total'].sort());
  assert.deepEqual(measure(summary.total), {
    lines: 80,
    branches: 100,
    functions: 100,
    statements: 80,
  });
});
