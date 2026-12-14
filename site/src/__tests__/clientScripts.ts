// The browser scripts as `vite build --mode client` bundles them (in memory), for the bundle
// tests, and the gzipped budget of each.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Rollup } from 'vite';
import { CLIENT_MODE } from '../buildEntries';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** The /join script's gzipped budget (docs/SITE_BRIEF.md: keep the JS tiny). */
export const MAX_JOIN_SCRIPT_GZIP = 12_000;
/** The menu script is on every page: a few hundred bytes. */
export const MAX_MENU_SCRIPT_GZIP = 1_000;
/** The forms' script is on most pages: the shared schema on zod/mini, no full zod. */
export const MAX_FORMS_SCRIPT_GZIP = 10_000;
/** The visit count is on every page and /join: no zod, a couple of kilobytes. */
export const MAX_PAGE_VIEW_SCRIPT_GZIP = 2_500;

async function clientChunks(): Promise<Rollup.OutputChunk[]> {
  const result = await build({
    root: ROOT,
    configFile: join(ROOT, 'vite.config.ts'),
    configLoader: 'runner',
    mode: CLIENT_MODE,
    logLevel: 'silent',
    build: { write: false, manifest: false },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as Rollup.RollupOutput[];
  return outputs.flatMap((o) =>
    o.output.filter((c): c is Rollup.OutputChunk => c.type === 'chunk'),
  );
}

/**
 * Builds the client scripts once before the calling describe's tests: every chunk, and a chunk by
 * its name.
 */
export function useClientChunks() {
  let chunks: Rollup.OutputChunk[];
  beforeAll(async () => {
    chunks = await clientChunks();
  }, 60_000);
  return {
    chunks: () => chunks,
    chunk: (name: string) => chunks.find((c) => c.name === name)!,
  };
}
