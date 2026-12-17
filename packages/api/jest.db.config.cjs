/**
 * Tests against DynamoDB Local (DYNAMODB_ENDPOINT, default http://localhost:8000). With
 * --coverage they write coverage-db/, merged with the unit run's for the floors (check-merged.cjs).
 */
const { jestDbCoverage } = require('../../scripts/test-coverage/coverage.cjs');
const base = require('./jest.config.cjs');

module.exports = {
  ...base,
  ...jestDbCoverage(__dirname),
  testMatch: ['**/__tests__/**/*.db.test.ts'],
  testPathIgnorePatterns: [],
  testTimeout: 30_000,
};
