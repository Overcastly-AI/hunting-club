// The one coverage setup for every workspace's test runner (docs/QUALITY_BAR.md, "Coverage").
// Jest workspaces spread `jestCoverage(__dirname)` into their config; Vitest workspaces set
// `test.coverage` to `vitestCoverage(__dirname)`. Coverage is collected only with `--coverage`
// (`npm run test:coverage`, which CI runs), so a plain `npm test` stays as fast as before.
const { join, relative, resolve, sep } = require('node:path');
const FLOORS_FILE = 'scripts/test-coverage/floors.json';
const FLOORS = require('./floors.json');

const REPO_ROOT = resolve(__dirname, '../..');

/** Every source file in the workspace counts, tested or not. */
const INCLUDE = ['**/*.{ts,tsx,js,jsx,mjs,cjs}'];

/**
 * The only files left out: generated code, build output, and tests with their helpers.
 * Listed in docs/QUALITY_BAR.md; keep the two in step.
 */
const EXCLUDE = [
  // Dependencies, build output and generated code.
  '**/node_modules/**',
  '**/dist/**',
  '**/dist-kit/**',
  '**/coverage/**',
  '**/cdk.out/**',
  '**/.run-ts/**',
  '**/.expo/**',
  '**/ios/**',
  '**/android/**',
  '**/*.generated.ts',
  '**/*.d.ts',
  // Tests and test helpers (fakes, fixtures, runner setup).
  '**/__tests__/**',
  '**/__integration__/**',
  '**/*.test.{ts,tsx}',
  '**/test/**',
  '**/testing/**',
  '**/testing.ts',
  '**/test-utils/**',
  // The one in-memory club fake (@huntclub/shared/memoryClub): tests and the dev-only demo.
  '**/memoryClub/**',
  '**/jest.*',
  '**/vitest.config.ts',
];

/** One summary line per workspace in the log, plus a JSON summary for reading the numbers. */
const REPORTERS = ['text-summary', 'json-summary'];

/**
 * The floors of the workspace at `dir` (scripts/test-coverage/floors.json); they only go up.
 * `files` holds critical files' own floors (docs/QUALITY_BAR.md section 8), keyed by path from
 * the workspace; those files still count toward the workspace-wide floor too.
 */
function floorsFor(dir) {
  const workspace = relative(REPO_ROOT, dir).split(sep).join('/');
  const entry = FLOORS[workspace];
  if (!entry) throw new Error(`No coverage floors for ${workspace} in ${FLOORS_FILE}`);
  const { files = {}, ...workspaceFloors } = entry;
  return { workspaceFloors, files };
}

/**
 * Jest's built-in (babel-plugin-istanbul) coverage. The workspace floor is keyed by the
 * workspace's folder, not "global": Jest leaves files with their own floor out of "global", but
 * counts a file in every folder or file key it matches.
 */
function jestCoverage(dir) {
  const { workspaceFloors, files } = floorsFor(dir);
  const perFile = Object.entries(files).map(([path, floors]) => [join(dir, path), floors]);
  return {
    collectCoverageFrom: [...INCLUDE, ...EXCLUDE.map((glob) => `!${glob}`)],
    coverageReporters: REPORTERS,
    coverageThreshold: { [`${dir}${sep}`]: workspaceFloors, ...Object.fromEntries(perFile) },
  };
}

/**
 * Vitest's v8 provider (@vitest/coverage-v8). As with Jest, the workspace floor is a pattern
 * that matches every file, so files with their own floor count toward it too.
 */
function vitestCoverage(dir) {
  const { workspaceFloors, files } = floorsFor(dir);
  return {
    provider: 'v8',
    include: INCLUDE,
    exclude: EXCLUDE,
    reporter: REPORTERS,
    thresholds: { '**': workspaceFloors, ...files },
  };
}

module.exports = { jestCoverage, vitestCoverage };
