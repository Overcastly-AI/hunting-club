// Holds the admin's JavaScript needed before React's first render to a gzipped budget, as the
// first paint's stylesheet is held to its own (first-paint.ts). On slow 3G every file it waits
// for shares the line with the first paint (UI review 2026-12-09), so the build fails above it.
//
// What counts: every script index.html loads (the theme bootstrap, the first paint's script, the
// no-eval entry and the app's entry), each with the chunks it imports, and each module the entry
// loads on demand (main.tsx's import()s) with its chunks, but for the ones the first render does
// not wait for (AFTER_FIRST_RENDER): they load beside it, behind the admin's own placeholder.
// A new import() in main.tsx counts until it is named there.
import type { Logger, Plugin, Rollup } from 'vite';
import { gzippedSize } from './first-paint';

/**
 * The most the JavaScript before the first render may weigh gzipped (-9, as gzippedSize), in
 * bytes. PR #452 took it to 217 KB with the entry at 66 KB (React and react-dom's 64 KB of it);
 * the rest is Root, the placeholders and the kit's frame.
 */
export const FIRST_RENDER_JS_BUDGET = 150 * 1024;

/**
 * main.tsx's on-demand modules that React's first render does not wait for (paths from the web
 * folder): the admin (Root draws its placeholder until it arrives) and the club clients, whose
 * response schemas bring zod (Root hands them to the admin as a promise).
 */
export const AFTER_FIRST_RENDER = ['src/App.tsx', 'src/cloud.ts'] as const;

/** A script tag's file in index.html, relative to the build's base. */
const SCRIPT_SRC = /<script\b[^>]*\bsrc="([^"]+)"/g;

/**
 * The files the first render waits for, by name, and their gzipped sizes: index.html's scripts
 * (`html`, its src paths under `base`) and the entry's on-demand chunks but AFTER_FIRST_RENDER's,
 * each with every chunk it imports. Throws when a module named in AFTER_FIRST_RENDER is not one
 * of the entry's on-demand chunks (the list is out of date).
 */
export function firstRenderFiles(
  bundle: Rollup.OutputBundle,
  html: string,
  base: string,
): Map<string, number> {
  const chunks = Object.values(bundle).flatMap((file) => (file.type === 'chunk' ? [file] : []));
  const entry = chunks.find(
    (c) => c.isEntry && c.moduleIds.some((id) => id.endsWith('/src/main.tsx')),
  );
  if (!entry) throw new Error('No chunk holds src/main.tsx');
  const later = AFTER_FIRST_RENDER.map((path) => {
    const chunk = chunks.find((c) => c.facadeModuleId?.endsWith(`/${path}`));
    if (!chunk || !entry.dynamicImports.includes(chunk.fileName))
      throw new Error(
        `${path} is not loaded on demand by src/main.tsx: update AFTER_FIRST_RENDER (first-render-budget.ts)`,
      );
    return chunk.fileName;
  });
  const scripts = [...html.matchAll(SCRIPT_SRC)].map(([, src]) => src!.slice(base.length));
  const waits = [...scripts, ...entry.dynamicImports.filter((file) => !later.includes(file))];
  const sizes = new Map<string, number>();
  const add = (fileName: string) => {
    if (sizes.has(fileName)) return;
    const file = bundle[fileName];
    if (!file) throw new Error(`No ${fileName} in the bundle`);
    if (file.type === 'asset') return void sizes.set(fileName, gzippedSize(file.source.toString()));
    sizes.set(fileName, gzippedSize(file.code));
    file.imports.forEach(add);
  };
  waits.forEach(add);
  return sizes;
}

/** The files' total, in bytes. */
export const totalSize = (sizes: ReadonlyMap<string, number>) =>
  [...sizes.values()].reduce((sum, size) => sum + size, 0);

export function firstRenderBudget(): Plugin {
  let base = '/';
  let logger: Logger | undefined;
  return {
    name: 'huntclub-first-render-budget',
    apply: 'build',
    configResolved(config) {
      base = config.base;
      logger = config.logger;
    },
    // After every other plugin has added its files (the first paint's and the theme's scripts).
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const html = bundle['index.html'];
        if (html?.type !== 'asset') throw new Error('No index.html in the bundle');
        const size = totalSize(firstRenderFiles(bundle, html.source.toString(), base));
        const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
        if (size > FIRST_RENDER_JS_BUDGET)
          throw new Error(
            `The JavaScript before the first render is ${kb(size)} gzipped, over its ${kb(FIRST_RENDER_JS_BUDGET)} budget (first-render-budget.ts): the entry, Root or the placeholders import more than before.`,
          );
        logger?.info(
          `JavaScript before the first render: ${kb(size)} gzipped (budget ${kb(FIRST_RENDER_JS_BUDGET)})`,
        );
      },
    },
  };
}
