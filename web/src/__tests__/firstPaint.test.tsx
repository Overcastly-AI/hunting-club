// The first paint (UI review 2026-12-09, second pass): index.html carries the loading layout
// itself, its script names the page and the map style before the app runs, React takes over.
import { MAP_STYLE_ATTRIBUTE, THEME_ATTRIBUTE } from '@huntclub/design';
import { CLUB_MAP_LAYER_CHOICES, mapStyleIdOf, SECURE_KEYS } from '@huntclub/shared';
import { ADMIN_PATH } from '@huntclub/shared/app';
import { render } from '@testing-library/react';
import { firstPaint, firstPaintFiles, ROOT_ELEMENT } from '../../first-paint';
import { continueLoadingRun, Loading } from '../components/Loading';
import {
  APP_STYLE_ATTRIBUTE,
  applyAppStyles,
  endFirstPaint,
  FIRST_PAINT_ATTRIBUTE,
  FIRST_PAINT_PAGE_ATTRIBUTE,
  firstPaintShown,
} from '../components/firstPaint';
import { LAYERS_STORAGE_KEY, storedLayerChoices } from '../map/basemap';
import { firstPaintCss, firstPaintHtml, firstPaintJs } from '../shell/firstPaintBuild';
import { HOME_PATH, PAGES } from '../shell/routes';
import { MORE_LABEL, TABS } from '../shell/tabBar';

const html = document.documentElement;
const SESSION = SECURE_KEYS.webClubRefreshToken;

/** Runs the first-paint script at `url`, as the browser does in <head>. */
function boot(url: string) {
  history.replaceState(null, '', url);
  new Function(firstPaintJs())();
}

afterEach(() => {
  endFirstPaint();
  html.removeAttribute(THEME_ATTRIBUTE);
  localStorage.clear();
  history.replaceState(null, '', '/');
});

describe('first paint markup', () => {
  const markup = firstPaintHtml();
  const host = document.createElement('div');
  host.innerHTML = markup;

  it("draws every page's placeholder in the shell, its shapes already drawn", () => {
    for (const page of PAGES) {
      const el = host.querySelector(`[${FIRST_PAINT_PAGE_ATTRIBUTE}="${page.path}"]`)!;
      expect(el.querySelector('[data-slot="shell-skeleton"]')).toBeTruthy();
      expect(el.querySelector('[data-slot="loading"]')!.getAttribute('data-layout')).toBe(
        page.skeleton,
      );
      expect(el.querySelector('[data-slot="skeleton"]')).toBeTruthy();
    }
  });

  it('puts the tab bar’s real words in, and names no map style (the script puts it on <html>)', () => {
    const tabs = host.querySelector('[data-slot="shell-skeleton-tabs"]')!.textContent!;
    for (const word of [...TABS.map((t) => t.label), MORE_LABEL]) expect(tabs).toContain(word);
    const map = host.querySelector(`[${FIRST_PAINT_PAGE_ATTRIBUTE}="club"] [data-shape="map"]`)!;
    expect(map.hasAttribute(MAP_STYLE_ATTRIBUTE)).toBe(false);
  });

  it('has no inline style or script, which the CSP (style-src and script-src self) refuses', () => {
    expect(markup).not.toMatch(/\sstyle=/);
    expect(markup).not.toMatch(/<script/);
  });

  it('shows only the page the script names', () => {
    const css = firstPaintCss();
    expect(css).toContain(`[${FIRST_PAINT_PAGE_ATTRIBUTE}] { display: none; }`);
    for (const page of PAGES)
      expect(css).toContain(
        `html[${FIRST_PAINT_ATTRIBUTE}="${page.path}"] [${FIRST_PAINT_PAGE_ATTRIBUTE}="${page.path}"] { display: contents; }`,
      );
  });
});

describe('first paint script', () => {
  const root = ADMIN_PATH;

  it('names the page and the default map style for a kept session', () => {
    localStorage.setItem(SESSION, 'r');
    boot(root);
    expect(html.getAttribute(FIRST_PAINT_ATTRIBUTE)).toBe(HOME_PATH);
    expect(firstPaintShown()).toBe(true);
    expect(html.getAttribute(MAP_STYLE_ATTRIBUTE)).toBe(
      mapStyleIdOf(CLUB_MAP_LAYER_CHOICES, 'dark'),
    );
  });

  it.each([
    ['topo', 'light'],
    ['topo', 'dark'],
    ['aerial', 'light'],
    ['hybrid', 'light'],
  ] as const)('reads a stored %s in the %s theme as the app will', (basemap, theme) => {
    localStorage.setItem(SESSION, 'r');
    localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify({ basemap }));
    html.setAttribute(THEME_ATTRIBUTE, theme);
    boot(`${root}#/billing`);
    expect(html.getAttribute(FIRST_PAINT_ATTRIBUTE)).toBe('billing');
    expect(html.getAttribute(MAP_STYLE_ATTRIBUTE)).toBe(mapStyleIdOf(storedLayerChoices(), theme));
  });

  it('takes the defaults for unreadable choices', () => {
    localStorage.setItem(SESSION, 'r');
    localStorage.setItem(LAYERS_STORAGE_KEY, '{not json');
    boot(root);
    expect(html.getAttribute(MAP_STYLE_ATTRIBUTE)).toBe(
      mapStyleIdOf(CLUB_MAP_LAYER_CHOICES, 'dark'),
    );
  });

  it.each([
    ['no kept session', null, root],
    ['an unknown page', 'r', `${root}#/nowhere`],
    ['a path off the admin', 'r', '/checkout/done'],
  ])('leaves the page to React for %s', (_, session, url) => {
    if (session) localStorage.setItem(SESSION, session);
    boot(url);
    expect(firstPaintShown()).toBe(false);
  });

  it('comes off <html> once React draws', () => {
    localStorage.setItem(SESSION, 'r');
    boot(root);
    endFirstPaint();
    expect(html.hasAttribute(FIRST_PAINT_ATTRIBUTE)).toBe(false);
    expect(html.hasAttribute(MAP_STYLE_ATTRIBUTE)).toBe(false);
  });
});

describe('the hand-over', () => {
  it("draws React's placeholder shapes at once after the first paint, never a blank delay", () => {
    continueLoadingRun();
    const { container } = render(<Loading layout="billing" />);
    expect(container.querySelector('[data-shape="billing"]')).toBeTruthy();
  });

  it('writes the markup into #root, links its files right after the theme bootstrap, and loads the app’s stylesheets without blocking', () => {
    const plugin = firstPaint();
    (plugin.configResolved as unknown as (c: object) => void)({ base: '/app/' });
    const theme = '<script src="/app/assets/theme-0123456789.js"></script>';
    // The app's stylesheets: a rule the placeholder uses, one it never can, and a token.
    const appCss = [
      '@layer utilities{.h-lh{height:1lh}.not-in-the-markup{color:red}}',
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
    const { js, css } = firstPaintFiles(appCss);
    expect(out.indexOf(`/app/${js.fileName}`)).toBeGreaterThan(out.indexOf(theme));
    expect(out.indexOf(`/app/${css.fileName}`)).toBeLessThan(out.indexOf('<meta charset'));
    expect(out).toContain(`<div id="root">${firstPaintHtml()}</div>`);
    // The first paint's is the one render-blocking stylesheet; the app's load as print, and the
    // tokens, which it holds whole, are not asked for twice.
    expect(out.match(/<link rel="stylesheet"[^>]*>/g)).toEqual([
      `<link rel="stylesheet" href="/app/${css.fileName}">`,
      `<link rel="stylesheet" crossorigin href="/app/assets/index-abc.css" media="print" ${APP_STYLE_ATTRIBUTE}>`,
    ]);
    expect(css.source).toContain('.h-lh{height:1lh}');
    expect(css.source).not.toContain('not-in-the-markup');
    expect(css.source).toContain(':root{--canvas:#000}');
    expect(css.source).toContain(firstPaintCss());
  });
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
