import { createRequire } from 'node:module';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { ADMIN_PATH } from '@huntclub/shared/app';
import { buildVersion } from './build-version';
import { firstPaint } from './first-paint';
import { firstRenderBudget } from './first-render-budget';
import { globalStylesheet } from './global-stylesheet';
import { noEvalEntry } from './no-eval-entry';
import { siteHead } from './site-head';
import { themeBootstrap } from './theme-bootstrap';

// Node loads the shared CommonJS coverage setup (Vite's config runner can't).
const { vitestCoverage } = createRequire(import.meta.url)(
  '../scripts/test-coverage/coverage.cjs',
) as typeof import('../scripts/test-coverage/coverage.cjs');

export default defineConfig({
  // Served under /app/ (the public site is at the root): asset URLs are /app/assets/….
  base: ADMIN_PATH,
  plugins: [
    react(),
    tailwindcss(),
    noEvalEntry(),
    globalStylesheet(),
    siteHead(),
    themeBootstrap(),
    firstPaint(),
    buildVersion(),
    firstRenderBudget(),
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Rolldown merges modules the lazy chunks share into the entry by default, so the entry grew
    // with every page (the club schemas, map styles and the kit). Kept apart, they load with the
    // page that needs them and the entry holds only React and what starts the page (main.tsx).
    rolldownOptions: { experimental: { chunkOptimization: false } },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/__tests__/setup.ts'],
    coverage: vitestCoverage(import.meta.dirname),
  },
});
