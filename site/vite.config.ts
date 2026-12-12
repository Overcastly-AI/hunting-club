import { createRequire } from 'node:module';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import {
  CLIENT_MODE,
  FORMS_SCRIPT_ENTRY,
  JOIN_SCRIPT_ENTRY,
  MENU_SCRIPT_ENTRY,
  PAGE_VIEW_SCRIPT_ENTRY,
} from './src/buildEntries';

// Node loads the shared CommonJS coverage setup (Vite's config runner can't).
const { vitestCoverage } = createRequire(import.meta.url)(
  '../scripts/test-coverage/coverage.cjs',
) as typeof import('../scripts/test-coverage/coverage.cjs');

/**
 * Two builds. First `--mode client` bundles the menu and /join scripts into dist/assets (with a
 * manifest). Then the default build compiles src/prerender.tsx for Node (SSR), emitting
 * the fingerprinted font into dist/assets, and `node dist/.server/prerender.js` writes one
 * static HTML file per page (see src/routes.ts).
 */
export default defineConfig(({ mode }) => ({
  // The UI kit's stylesheet (src/ui.css): static CSS at build time, no client script.
  plugins: [tailwindcss()],
  build:
    mode === CLIENT_MODE
      ? {
          outDir: 'dist',
          emptyOutDir: true,
          manifest: true,
          rollupOptions: {
            input: {
              join: JOIN_SCRIPT_ENTRY,
              menu: MENU_SCRIPT_ENTRY,
              forms: FORMS_SCRIPT_ENTRY,
              pageview: PAGE_VIEW_SCRIPT_ENTRY,
            },
            output: { entryFileNames: 'assets/[name]-[hash].js' },
          },
        }
      : {
          ssr: 'src/prerender.tsx',
          outDir: 'dist',
          // Keep the client build's script and manifest.
          emptyOutDir: false,
          ssrEmitAssets: true,
          rollupOptions: {
            output: {
              entryFileNames: '.server/[name].js',
              assetFileNames: 'assets/[name]-[hash][extname]',
            },
          },
        },
  // Workspace packages are TypeScript sources: bundle them rather than import them at run time.
  ssr: { noExternal: [/^@huntclub\//] },
  test: { environment: 'node', globals: true, coverage: vitestCoverage(import.meta.dirname) },
}));
