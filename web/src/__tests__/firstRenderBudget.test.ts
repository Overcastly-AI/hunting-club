// The build's budget for the JavaScript before React's first render (first-render-budget.ts):
// what it counts, and that the build fails above it.
import { randomBytes } from 'node:crypto';
import type { Logger, Plugin, Rollup } from 'vite';
import { gzippedSize } from '../../first-paint';
import {
  AFTER_FIRST_RENDER,
  FIRST_RENDER_JS_BUDGET,
  firstRenderBudget,
  firstRenderFiles,
  totalSize,
} from '../../first-render-budget';

const BASE = '/app/';
const WEB = '/repo/web/';

const chunk = (
  fileName: string,
  code: string,
  more: Partial<Rollup.OutputChunk> = {},
): Rollup.OutputChunk =>
  ({
    type: 'chunk',
    fileName,
    code,
    isEntry: false,
    facadeModuleId: null,
    moduleIds: [],
    imports: [],
    dynamicImports: [],
    ...more,
  }) as unknown as Rollup.OutputChunk;

const asset = (fileName: string, source: string): Rollup.OutputAsset =>
  ({ type: 'asset', fileName, source }) as unknown as Rollup.OutputAsset;

const [APP, CLOUD] = AFTER_FIRST_RENDER;

/**
 * A build's files as the admin's is laid out: index.html's head scripts and the entry, which
 * imports React and loads Root, the placeholders, the club clients and the admin on demand.
 * `rootCode`: Root's code (to weigh the build).
 */
function bundle(rootCode = 'root'): Rollup.OutputBundle {
  const files = [
    asset('assets/theme.js', 'theme'),
    chunk('assets/no-eval.js', 'noEval', { isEntry: true, imports: ['assets/zod-core.js'] }),
    chunk('assets/zod-core.js', 'zod config'),
    chunk('assets/index.js', 'entry', {
      isEntry: true,
      moduleIds: [`${WEB}src/main.tsx`],
      imports: ['assets/react.js'],
      dynamicImports: ['assets/Root.js', 'assets/Loading.js', 'assets/cloud.js', 'assets/App.js'],
    }),
    chunk('assets/react.js', 'react'),
    chunk('assets/Root.js', rootCode, {
      facadeModuleId: `${WEB}src/Root.tsx`,
      imports: ['assets/react.js', 'assets/kit.js'],
    }),
    chunk('assets/kit.js', 'kit'),
    chunk('assets/Loading.js', 'loading', { facadeModuleId: `${WEB}src/components/Loading.tsx` }),
    chunk('assets/cloud.js', 'cloud', {
      facadeModuleId: `${WEB}${CLOUD}`,
      imports: ['assets/zod.js'],
    }),
    chunk('assets/App.js', 'app', { facadeModuleId: `${WEB}${APP}`, imports: ['assets/zod.js'] }),
    chunk('assets/zod.js', 'zod'),
    asset(
      'index.html',
      `<script src="${BASE}assets/theme.js"></script><script type="module" crossorigin src="${BASE}assets/no-eval.js"></script><script type="module" crossorigin src="${BASE}assets/index.js"></script>`,
    ),
  ];
  return Object.fromEntries(files.map((file) => [file.fileName, file]));
}

const html = (files: Rollup.OutputBundle) => (files['index.html'] as Rollup.OutputAsset).source;

describe('the JavaScript before the first render', () => {
  it("counts index.html's scripts and the awaited on-demand modules, each with what it imports", () => {
    const files = bundle();
    const sizes = firstRenderFiles(files, html(files).toString(), BASE);
    expect([...sizes.keys()].sort()).toEqual([
      'assets/Loading.js',
      'assets/Root.js',
      'assets/index.js',
      'assets/kit.js',
      'assets/no-eval.js',
      'assets/react.js',
      'assets/theme.js',
      'assets/zod-core.js',
    ]);
    expect(sizes.get('assets/kit.js')).toBe(gzippedSize('kit'));
    expect(totalSize(sizes)).toBe([...sizes.values()].reduce((a, b) => a + b));
  });

  it('leaves out the admin and the club clients (and zod with them), which load behind a placeholder', () => {
    const files = bundle();
    const sizes = firstRenderFiles(files, html(files).toString(), BASE);
    for (const file of ['assets/App.js', 'assets/cloud.js', 'assets/zod.js'])
      expect(sizes.has(file)).toBe(false);
  });

  it('fails when a module it leaves out is no longer loaded on demand by main.tsx', () => {
    const files = bundle();
    const entry = files['assets/index.js'] as Rollup.OutputChunk;
    entry.dynamicImports = entry.dynamicImports.filter((file) => file !== 'assets/cloud.js');
    expect(() => firstRenderFiles(files, html(files).toString(), BASE)).toThrow(
      /AFTER_FIRST_RENDER/,
    );
  });

  it('fails the build above its budget, and says what it weighs below it', () => {
    const plugin = firstRenderBudget() as Plugin & {
      configResolved: (config: { base: string; logger: Pick<Logger, 'info'> }) => void;
      generateBundle: { handler: (options: unknown, files: Rollup.OutputBundle) => void };
    };
    const info = vi.fn();
    plugin.configResolved({ base: BASE, logger: { info } });
    plugin.generateBundle.handler({}, bundle());
    expect(info).toHaveBeenCalledWith(expect.stringMatching(/before the first render: [\d.]+ KB/));
    // Random bytes do not compress: Root alone is then over the budget.
    const heavy = randomBytes(FIRST_RENDER_JS_BUDGET + 1024).toString('latin1');
    expect(() => plugin.generateBundle.handler({}, bundle(heavy))).toThrow(
      /over its [\d.]+ KB budget/,
    );
  });
});
