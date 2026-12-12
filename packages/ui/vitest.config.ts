import { createRequire } from 'node:module';
import { defineConfig } from 'vitest/config';

// Node loads the shared CommonJS coverage setup (Vite's config runner can't).
const { vitestCoverage } = createRequire(import.meta.url)(
  '../../scripts/test-coverage/coverage.cjs',
) as typeof import('../../scripts/test-coverage/coverage.cjs');

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/testing/setup.ts'],
    coverage: vitestCoverage(import.meta.dirname),
  },
});
