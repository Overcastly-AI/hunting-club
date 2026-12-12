const { jestCoverage } = require('../../scripts/test-coverage/coverage.cjs');

/** Jest runs the TypeScript sources through ts-jest. @meshtastic/protobufs is
 * ESM-only, so it is transformed to CommonJS as well. */
module.exports = {
  ...jestCoverage(__dirname),
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.jest.json' }],
  },
  transformIgnorePatterns: ['/node_modules/(?!@meshtastic/protobufs/)'],
};
