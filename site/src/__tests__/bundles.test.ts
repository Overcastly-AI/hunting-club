// The browser scripts as `vite build --mode client` bundles them (in memory): the header
// menu's and /join's, and they stay small (no protobuf codec, no page art).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, type Rollup } from 'vite';
import {
  CLIENT_MODE,
  FORMS_SCRIPT_ENTRY,
  JOIN_SCRIPT_ENTRY,
  MENU_SCRIPT_ENTRY,
  PAGE_VIEW_SCRIPT_ENTRY,
} from '../buildEntries';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** The /join script's gzipped budget (docs/SITE_BRIEF.md: keep the JS tiny). */
const MAX_JOIN_SCRIPT_GZIP = 12_000;
/** The menu script is on every page: a few hundred bytes. */
const MAX_MENU_SCRIPT_GZIP = 1_000;
/** The forms' script is on most pages: the shared schema on zod/mini, no full zod. */
const MAX_FORMS_SCRIPT_GZIP = 10_000;
/** The visit count is on every page and /join: no zod, a couple of kilobytes. */
const MAX_PAGE_VIEW_SCRIPT_GZIP = 2_500;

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

describe('client scripts', () => {
  let chunks: Rollup.OutputChunk[];
  const chunk = (name: string) => chunks.find((c) => c.name === name)!;
  beforeAll(async () => {
    chunks = await clientChunks();
  }, 60_000);

  it('are four scripts (the header menu, the forms, the visit count and /join), the constants the forms and the count share, and the share tags the count and /join share', () => {
    expect(chunks.map((c) => c.name).sort()).toEqual([
      'app',
      'forms',
      'join',
      'menu',
      'pageview',
      'shareLinks',
    ]);
    // The share tags (B3): the allow-list and how a tag is read or written, a few hundred bytes.
    const tags = chunk('shareLinks');
    expect(tags.isEntry).toBe(false);
    expect(tags.moduleIds.every((id) => /\/packages\/shared\/src\/shareLinks\.ts$/.test(id))).toBe(
      true,
    );
    expect(gzipSync(tags.code).length).toBeLessThanOrEqual(MAX_MENU_SCRIPT_GZIP);
    // The shared chunk is the app constants only (paths and domains), a few hundred bytes.
    const shared = chunk('app');
    expect(shared.isEntry).toBe(false);
    expect(shared.moduleIds.every((id) => /\/packages\/shared\/src\/app\.ts$/.test(id))).toBe(true);
    expect(gzipSync(shared.code).length).toBeLessThanOrEqual(MAX_MENU_SCRIPT_GZIP);
    expect(chunk('pageview').facadeModuleId?.endsWith(PAGE_VIEW_SCRIPT_ENTRY)).toBe(true);
    expect(chunk('forms').facadeModuleId?.endsWith(FORMS_SCRIPT_ENTRY)).toBe(true);
    expect(chunk('join').facadeModuleId?.endsWith(JOIN_SCRIPT_ENTRY)).toBe(true);
    expect(chunk('menu').facadeModuleId?.endsWith(MENU_SCRIPT_ENTRY)).toBe(true);
  });

  it('keep the /join script small, with no page art or icons in it', () => {
    const join = chunk('join');
    expect(join.moduleIds.filter((id) => /dawn|aerial|lucide/i.test(id))).toEqual([]);
    expect(gzipSync(join.code).length).toBeLessThanOrEqual(MAX_JOIN_SCRIPT_GZIP);
  });

  it('keep the forms script small: the forms, the shared schema, zod/mini, the app constants and the error copy shape', () => {
    const forms = chunk('forms');
    const outside = forms.moduleIds.filter(
      (id) =>
        !/\/site\/src\/forms\//.test(id) &&
        !/\/packages\/shared\/src\/(app|siteForms|usStates|time|schemaRuntime|errorCopy)\.ts$/.test(
          id,
        ) &&
        !/\/node_modules\/zod\/v4\/(core|mini)\//.test(id),
    );
    expect(outside).toEqual([]);
    expect(gzipSync(forms.code).length).toBeLessThanOrEqual(MAX_FORMS_SCRIPT_GZIP);
  });

  it('keep the menu script tiny, with nothing but the menu in it', () => {
    const menu = chunk('menu');
    expect(menu.moduleIds.filter((id) => !/\/src\/menu\//.test(id))).toEqual([]);
    expect(gzipSync(menu.code).length).toBeLessThanOrEqual(MAX_MENU_SCRIPT_GZIP);
  });

  it('keep the visit count tiny: no schema library, and nothing that reads or stores anything about the browser', () => {
    const pageview = chunk('pageview');
    const outside = pageview.moduleIds.filter(
      (id) =>
        !/\/site\/src\/(analytics\/|endpoints\.ts$)/.test(id) &&
        !/\/packages\/shared\/src\/(app|cloud|siteAnalytics|time)\.ts$/.test(id),
    );
    expect(outside).toEqual([]);
    expect(gzipSync(pageview.code).length).toBeLessThanOrEqual(MAX_PAGE_VIEW_SCRIPT_GZIP);
    // No cookies, browser storage or fingerprinting: none of these is even named.
    for (const word of [
      'cookie',
      'localStorage',
      'sessionStorage',
      'indexedDB',
      'userAgent',
      'screen',
      'devicePixelRatio',
      'getContext',
      'plugins',
      'hardwareConcurrency',
      'languages',
    ]) {
      expect(pageview.code).not.toContain(word);
    }
  });
});
