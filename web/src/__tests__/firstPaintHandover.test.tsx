// The first paint's hand-over (UI review 2026-12-09, second pass): the build writes the markup
// into #root with its files, React's placeholders draw at once, and the app's stylesheets load
// without blocking.
import { render } from '@testing-library/react';
import {
  FIRST_PAINT_CSS_BUDGET,
  firstPaint,
  firstPaintFiles,
  gzippedSize,
  ROOT_ELEMENT,
} from '../../first-paint';
import { shortClassNames } from '../../css-subset';
import { continueLoadingRun, Loading } from '../components/Loading';
import { APP_STYLE_ATTRIBUTE, applyAppStyles } from '../components/firstPaint';
import { firstPaintCss, firstPaintHtml } from '../shell/firstPaintBuild';

describe('the hand-over', () => {
  it("draws React's placeholder shapes at once after the first paint, never a blank delay", () => {
    continueLoadingRun();
    const { container } = render(<Loading layout="billing" />);
    expect(container.querySelector('[data-shape="billing"]')).toBeTruthy();
  });

  it('fails the build when its stylesheet is over its gzipped budget', () => {
    // Rules the placeholder uses, each with a value gzip cannot fold away.
    const rules = Array.from(
      { length: 4000 },
      (_, i) => `.h-lh{--x${i}:${(i * 7919) % 104729};height:var(--x${i})}`,
    );
    expect(gzippedSize(firstPaintFiles(['.h-lh{height:1lh}']).css.source)).toBeLessThan(
      FIRST_PAINT_CSS_BUDGET,
    );
    expect(() => firstPaintFiles([rules.join('')])).toThrow(/over its \d+ byte budget/);
  });
});

it('writes the markup into #root, links its files right after the theme bootstrap, and loads the app’s stylesheets without blocking', () => {
  const plugin = firstPaint();
  (plugin.configResolved as unknown as (c: object) => void)({ base: '/app/' });
  const theme = '<script src="/app/assets/theme-0123456789.js"></script>';
  // The app's stylesheets: a rule the placeholder uses (reading a token), one it never can,
  // and the token.
  const appCss = [
    '@layer utilities{.h-lh{height:1lh;color:var(--canvas)}.not-in-the-markup{color:red}}',
    ':root{--canvas:#000}',
  ];
  const links = [
    '<link rel="stylesheet" crossorigin href="/app/assets/index-abc.css">',
    '<link rel="stylesheet" href="/app/assets/global-def.css">',
  ];
  const bundle = {
    'assets/index-abc.css': { type: 'asset', source: appCss[0] },
    'assets/global-def.css': { type: 'asset', source: new TextEncoder().encode(appCss[1]) },
  };
  const out = (
    plugin.transformIndexHtml as unknown as {
      handler: (h: string, ctx: { bundle: object }) => string;
    }
  ).handler(
    `<head>${theme}<meta charset="UTF-8" />${links.join('')}</head><body>${ROOT_ELEMENT}</body>`,
    { bundle },
  );
  const { js, css, html } = firstPaintFiles(appCss);
  expect(out.indexOf(`/app/${js.fileName}`)).toBeGreaterThan(out.indexOf(theme));
  expect(out.indexOf(`/app/${css.fileName}`)).toBeLessThan(out.indexOf('<meta charset'));
  // The markup, its classes by their short names (the same but for them).
  expect(out).toContain(`<div id="root">${html}</div>`);
  const unclassed = (markup: string) => markup.replace(/\sclass="[^"]*"/g, '');
  expect(unclassed(html)).toBe(unclassed(firstPaintHtml()));
  // The first paint's is the one render-blocking stylesheet; the app's load as print, and the
  // tokens, which it holds whole, are not asked for twice.
  expect(out.match(/<link rel="stylesheet"[^>]*>/g)).toEqual([
    `<link rel="stylesheet" href="/app/${css.fileName}">`,
    `<link rel="stylesheet" crossorigin href="/app/assets/index-abc.css" media="print" ${APP_STYLE_ATTRIBUTE}>`,
  ]);
  // The rule, by the short name the markup's h-lh goes by.
  const short = shortClassNames(firstPaintHtml(), appCss).get('h-lh');
  expect(short).toMatch(/^[a-z]{1,3}$/);
  expect(css.source).toContain(`.${short}{height:1lh;color:var(--canvas)}`);
  expect(css.source).not.toContain('not-in-the-markup');
  expect(css.source).toContain(':root{--canvas:#000}');
  expect(css.source).toContain(firstPaintCss());
});

describe("the app's stylesheets", () => {
  afterEach(() =>
    document.head.querySelectorAll(`[${APP_STYLE_ATTRIBUTE}]`).forEach((l) => l.remove()),
  );

  /** A print link as index.html carries it; jsdom never loads it (no sheet until `load`). */
  function appLink() {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.media = 'print';
    link.setAttribute(APP_STYLE_ATTRIBUTE, '');
    document.head.append(link);
    return link;
  }

  it('turns each on once it has loaded (or failed), and only then lets React draw', async () => {
    const [loaded, failed] = [appLink(), appLink()];
    let on = false;
    const done = applyAppStyles().then(() => (on = true));
    await Promise.resolve();
    expect(on).toBe(false);
    expect(loaded.media).toBe('print');
    loaded.dispatchEvent(new Event('load'));
    failed.dispatchEvent(new Event('error'));
    await done;
    expect([loaded.media, failed.media]).toEqual(['all', 'all']);
  });

  it('resolves at once where there are none (vite dev)', async () => {
    await expect(applyAppStyles()).resolves.toBeUndefined();
  });
});
