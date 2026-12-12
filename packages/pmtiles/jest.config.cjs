const { jestCoverage } = require('../../scripts/test-coverage/coverage.cjs');

/** Same Jest setup as @huntclub/club-data's unit tests (single source); only the coverage floors differ. */
module.exports = { ...require('../club-data/jest.config.cjs'), ...jestCoverage(__dirname) };
