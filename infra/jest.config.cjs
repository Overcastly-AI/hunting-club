const { jestCoverage } = require('../scripts/test-coverage/coverage.cjs');

/** Jest runs the TypeScript sources (stacks, config, Lambda handlers) through ts-jest. */
module.exports = {
  ...jestCoverage(__dirname),
  testEnvironment: 'node',
  // Tests live in test/; the source folders are roots too so untested files count in coverage.
  roots: [
    '<rootDir>/test',
    '<rootDir>/src',
    '<rootDir>/lambda',
    '<rootDir>/bin',
    '<rootDir>/config',
  ],
  testMatch: ['**/*.test.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.jest.json' }] },
  // Synthesizing bundles each Lambda with esbuild.
  testTimeout: 120000,
  // Synth output goes to the run's own temp folder, removed after the run (test/synthOutput.ts).
  globalSetup: '<rootDir>/test/globalSetup.ts',
  globalTeardown: '<rootDir>/test/globalTeardown.ts',
};
