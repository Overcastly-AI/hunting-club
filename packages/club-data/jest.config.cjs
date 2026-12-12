const { jestCoverage } = require('../../scripts/test-coverage/coverage.cjs');

/** Unit tests (no database). DynamoDB Local tests (*.db.test.ts) run with jest.db.config.cjs. */
module.exports = {
  ...jestCoverage(__dirname),
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  testPathIgnorePatterns: ['\\.db\\.test\\.ts$'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.jest.json' }],
  },
};
