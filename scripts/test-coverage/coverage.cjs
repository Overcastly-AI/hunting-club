// The one coverage setup for every workspace's test runner (docs/QUALITY_BAR.md, "Coverage").
// Jest workspaces spread `jestCoverage(__dirname)` into their config; Vitest workspaces set
// `test.coverage` to `vitestCoverage(__dirname)`. Coverage is collected only with `--coverage`
// (`npm run test:coverage`, which CI runs), so a plain `npm test` stays as fast as before.
const { join, relative, resolve, sep } = require('node:path');
const FLOORS_FILE = 'scripts/test-coverage/floors.json';
const FLOORS = require('./floors.json');

const REPO_ROOT = resolve(__dirname, '../..');

/**
 * Workspaces with a DynamoDB Local suite (`test:db`, jest.db.config.cjs). Their floors gate the
 * unit and DynamoDB Local runs merged (check-merged.cjs, run by CI's club-data job), so their
 * unit run alone has no threshold. Each run writes istanbul's coverage-final.json: the unit run
 * to `coverage/`, the DynamoDB Local run to DB_COVERAGE_DIR.
 */
const DB_SUITE_WORKSPACES = ['packages/api', 'packages/club-data'];
const DB_COVERAGE_DIR = 'coverage-db';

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
  '**/coverage-db/**',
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

/**
 * Build tools, left out of their own workspace's figures so those measure product code: the
 * site's scripts and build-time prerender, infra's CDK entry points and command-line tools, and
 * the tile build's command line. Paths from the workspace's folder.
 */
const BUILD_TOOLS = {
  site: ['scripts/**', 'src/prerender.tsx'],
  infra: ['bin/**', 'src/tileBuild/cli.ts'],
};

/** What a workspace leaves out: EXCLUDE, and its build tools. */
const excludeFor = (dir) => [...EXCLUDE, ...(BUILD_TOOLS[workspaceOf(dir)] ?? [])];

/** One summary line per workspace in the log, plus a JSON summary for reading the numbers. */
const REPORTERS = ['text-summary', 'json-summary'];

/**
 * The floors of the workspace at `dir` (scripts/test-coverage/floors.json); they only go up.
 * `files` holds critical files' own floors (docs/QUALITY_BAR.md section 8), keyed by path from
 * the workspace; those files still count toward the workspace-wide floor too.
 */
const workspaceOf = (dir) => relative(REPO_ROOT, dir).split(sep).join('/');

function floorsFor(dir) {
  const workspace = workspaceOf(dir);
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
  const collectCoverageFrom = [...INCLUDE, ...excludeFor(dir).map((glob) => `!${glob}`)];
  if (DB_SUITE_WORKSPACES.includes(workspaceOf(dir))) {
    // Gated on the merged numbers instead (check-merged.cjs); 'json' is what it merges.
    return { collectCoverageFrom, coverageReporters: [...REPORTERS, 'json'] };
  }
  const perFile = Object.entries(files).map(([path, floors]) => [join(dir, path), floors]);
  return {
    collectCoverageFrom,
    coverageReporters: REPORTERS,
    coverageThreshold: { [`${dir}${sep}`]: workspaceFloors, ...Object.fromEntries(perFile) },
  };
}

/**
 * A DynamoDB Local suite's coverage (jest.db.config.cjs, over its unit config): the same files
 * and reporters, written to DB_COVERAGE_DIR so the unit run's numbers stay beside it.
 */
function jestDbCoverage(dir) {
  return { ...jestCoverage(dir), coverageDirectory: join(dir, DB_COVERAGE_DIR) };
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
    exclude: excludeFor(dir),
    reporter: REPORTERS,
    thresholds: { '**': workspaceFloors, ...files },
  };
}

module.exports = {
  DB_COVERAGE_DIR,
  DB_SUITE_WORKSPACES,
  REPO_ROOT,
  jestCoverage,
  jestDbCoverage,
  vitestCoverage,
};
