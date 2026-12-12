const { jestCoverage } = require('../../scripts/test-coverage/coverage.cjs');

/** Same Jest setup as @huntclub/mesh (single source); only the package root and coverage floors differ. */
module.exports = { ...require('../mesh/jest.config.cjs'), ...jestCoverage(__dirname) };
