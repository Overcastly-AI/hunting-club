// Writes the admin's first paint into index.html at build time (UI review 2026-12-09, second
// pass: My club and Billing were blank for 1-2 s on slow 3G until the app's code ran): every
// page's loading layout (src/shell/firstPaintBuild.tsx, from ShellSkeleton) inside #root, which
// React replaces when it mounts; its stylesheet and its script, each a fingerprinted file linked
// from <head> (no inline style or script: the CSP stays style-src and script-src 'self'). The
// script runs after the theme bootstrap (theme-bootstrap.ts), before the body is parsed.
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
import { firstPaintCss, firstPaintHtml, firstPaintJs } from './src/shell/firstPaintBuild';

/** The empty root index.html carries, which the build fills. */
export const ROOT_ELEMENT = '<div id="root"></div>';

const fingerprint = (name: string, source: string, ext: string) =>
  `assets/${name}-${createHash('sha256').update(source).digest('hex').slice(0, 10)}.${ext}`;

/** The first paint's files, named by their content so index.html can link them before they are written. */
export function firstPaintFiles() {
  const js = firstPaintJs();
  const css = firstPaintCss();
  return {
    js: { fileName: fingerprint('first-paint', js, 'js'), source: js },
    css: { fileName: fingerprint('first-paint', css, 'css'), source: css },
  };
}

export function firstPaint(): Plugin {
  let base = '/';
  return {
    name: 'huntclub-first-paint',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    generateBundle() {
      for (const file of Object.values(firstPaintFiles()))
        this.emitFile({ type: 'asset', ...file });
    },
    // After the other plugins: the markup goes into #root, and the script and stylesheet right
    // after the theme bootstrap (first in <head>, theme-bootstrap.ts), whose data-theme the
    // script reads; asked for before the app's modules, so a slow network never holds them.
    transformIndexHtml: {
      order: 'post',
      handler: (html) => {
        if (!html.includes(ROOT_ELEMENT)) throw new Error(`No ${ROOT_ELEMENT} in index.html`);
        const theme = /<script src="[^"]*\/theme-[0-9a-f]+\.js"><\/script>/.exec(html);
        if (!theme) throw new Error('No theme bootstrap script in index.html');
        const { js, css } = firstPaintFiles();
        const tags = [
          `<script src="${base}${js.fileName}"></script>`,
          `<link rel="stylesheet" href="${base}${css.fileName}">`,
        ].join('\n    ');
        return html
          .replace(theme[0], `${theme[0]}\n    ${tags}`)
          .replace(ROOT_ELEMENT, `<div id="root">${firstPaintHtml()}</div>`);
      },
    },
  };
}
