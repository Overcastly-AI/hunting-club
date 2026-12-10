// Writes the admin's first paint into index.html at build time (UI review 2026-12-09, second
// pass: My club and Billing were blank for 1-2 s on slow 3G until the app's code ran): every
// page's loading layout (src/shell/firstPaintBuild.tsx, from ShellSkeleton) inside #root, which
// React replaces when it mounts; its stylesheet and its script, each a fingerprinted file linked
// from <head> (no inline style or script: the CSP stays style-src and script-src 'self'). The
// script runs after the theme bootstrap (theme-bootstrap.ts), before the body is parsed.
//
// Its stylesheet is the page's only render-blocking one (round 3: the app's 80 KB stylesheet
// shared slow 3G with the app's modules and held the first paint to 2.6-3.0 s): the rules of the
// app's own stylesheets that the placeholder's markup uses (css-subset.ts), then which page's
// placeholder shows. The app's stylesheets are linked media="print" with APP_STYLE_ATTRIBUTE,
// so they load without blocking, and the app turns them on before React draws (applyAppStyles);
// one the placeholder uses whole is in it and is not linked twice. Round 4: only the rules,
// tokens and keyframes the placeholders can use (css-subset.ts), under a gzipped budget the build
// holds it to (FIRST_PAINT_CSS_BUDGET).
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import type { IndexHtmlTransformContext, Plugin } from 'vite';
import { markupOf, renameClasses, shortClassNames, subsetCss } from './css-subset';
import { APP_STYLE_ATTRIBUTE } from './src/components/firstPaint';
import {
  FIRST_PAINT_ROOT_ATTRIBUTES,
  firstPaintCss,
  firstPaintHtml,
  firstPaintJs,
} from './src/shell/firstPaintBuild';

/** The empty root index.html carries, which the build fills. */
export const ROOT_ELEMENT = '<div id="root"></div>';

const fingerprint = (name: string, source: string, ext: string) =>
  `assets/${name}-${createHash('sha256').update(source).digest('hex').slice(0, 10)}.${ext}`;

/** A stylesheet link in index.html (Vite's for the app's CSS, global-stylesheet.ts's). */
const STYLESHEET_LINK = /<link rel="stylesheet"((?: crossorigin)?) href="([^"]+)">/g;

/**
 * The first paint's markup and stylesheet: what its markup uses of the app's stylesheets
 * (`appCss`, in index.html's order), then which page's placeholder shows; which of the app's
 * stylesheets it holds whole (`whole`, by index); and the markup (`html`), its classes by short
 * names in both (shortClassNames: React's own markup, which replaces it, keeps the long ones).
 */
export function firstPaintStylesheet(appCss: readonly string[]) {
  const html = firstPaintHtml();
  const names = shortClassNames(html, appCss);
  const used = subsetCss(appCss, markupOf(html, FIRST_PAINT_ROOT_ATTRIBUTES), names);
  return {
    css: `${used.css.join('\n')}\n${firstPaintCss()}\n`,
    whole: used.whole,
    html: renameClasses(html, names),
  };
}

/**
 * The most the first paint's stylesheet may weigh gzipped, in bytes: it blocks the first paint,
 * and on slow 3G it shares the line with the app's module preloads (UI review 2026-12-09, round
 * 4: 9.7 KB compressed held the first paint to 2.3-2.7 s on dev). The build fails above it. Its
 * floor is what the shell and every page's placeholder need to stand where the pages land
 * (about 2.4 KB of base, tokens and faces and 3.1 KB of utilities); the 2 KB asked for would
 * leave cards out of the first paint.
 */
export const FIRST_PAINT_CSS_BUDGET = 5.75 * 1024;

/** The first paint's stylesheet's gzipped size, as CloudFront serves it. */
export const gzippedSize = (text: string) => gzipSync(text, { level: 9 }).length;

/**
 * The first paint's files, named by their content so index.html can link them, and which of
 * the app's stylesheets its own holds whole (firstPaintStylesheet). Throws when its stylesheet
 * is over FIRST_PAINT_CSS_BUDGET.
 */
export function firstPaintFiles(appCss: readonly string[]) {
  const js = firstPaintJs();
  const { css, whole, html } = firstPaintStylesheet(appCss);
  const size = gzippedSize(css);
  if (size > FIRST_PAINT_CSS_BUDGET)
    throw new Error(
      `The first paint's stylesheet is ${size} bytes gzipped, over its ${FIRST_PAINT_CSS_BUDGET} byte budget (first-paint.ts): its placeholders use more of the app's CSS than before.`,
    );
  return {
    js: { fileName: fingerprint('first-paint', js, 'js'), source: js },
    css: { fileName: fingerprint('first-paint', css, 'css'), source: css },
    whole,
    html,
  };
}

/** A built file's text, from the bundle index.html is written beside. */
function bundled(ctx: IndexHtmlTransformContext | undefined, fileName: string): string {
  const file = ctx?.bundle?.[fileName];
  if (!file || file.type !== 'asset') throw new Error(`No ${fileName} in the bundle`);
  return typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source);
}

export function firstPaint(): Plugin {
  let base = '/';
  let files: ReturnType<typeof firstPaintFiles> | undefined;
  return {
    name: 'huntclub-first-paint',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    // After index.html is written (its transform below names the files).
    generateBundle: {
      order: 'post',
      handler() {
        if (!files) throw new Error('index.html was not transformed');
        for (const file of [files.js, files.css]) this.emitFile({ type: 'asset', ...file });
      },
    },
    // After the other plugins: the markup goes into #root, and the script and stylesheet right
    // after the theme bootstrap (first in <head>, theme-bootstrap.ts), whose data-theme the
    // script reads; asked for before the app's modules, so a slow network never holds them.
    transformIndexHtml: {
      order: 'post',
      handler: (html, ctx) => {
        if (!html.includes(ROOT_ELEMENT)) throw new Error(`No ${ROOT_ELEMENT} in index.html`);
        const theme = /<script src="[^"]*\/theme-[0-9a-f]+\.js"><\/script>/.exec(html);
        if (!theme) throw new Error('No theme bootstrap script in index.html');
        const links = [...html.matchAll(STYLESHEET_LINK)];
        if (!links.length) throw new Error('No app stylesheet in index.html');
        const appCss = links.map(([, , href]) => bundled(ctx, href!.slice(base.length)));
        files = firstPaintFiles(appCss);
        const { whole } = files;
        let link = 0;
        const tags = [
          `<script src="${base}${files.js.fileName}"></script>`,
          `<link rel="stylesheet" href="${base}${files.css.fileName}">`,
        ].join('\n    ');
        return html
          .replace(STYLESHEET_LINK, (_, crossorigin: string, href: string) =>
            whole[link++]
              ? ''
              : `<link rel="stylesheet"${crossorigin} href="${href}" media="print" ${APP_STYLE_ATTRIBUTE}>`,
          )
          .replace(theme[0], `${theme[0]}\n    ${tags}`)
          .replace(ROOT_ELEMENT, `<div id="root">${files.html}</div>`);
      },
    },
  };
}
