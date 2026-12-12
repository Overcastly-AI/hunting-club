const { jestCoverage } = require('../../scripts/test-coverage/coverage.cjs');

/** Node-only checks of the design package's dev scripts (the tokens themselves are platform-neutral). */
module.exports = {
  ...jestCoverage(__dirname),
  testEnvironment: 'node',
  // Tests live in scripts/; src/ is a root too so untested token files count in coverage.
  roots: ['<rootDir>/scripts', '<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.scripts.json' }],
  },
};
