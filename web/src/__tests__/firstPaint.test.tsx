// The first paint (UI review 2026-12-09, second pass): index.html carries the loading layout
// itself, its script names the page and the map style before the app runs, React takes over.
import { MAP_STYLE_ATTRIBUTE, THEME_ATTRIBUTE } from '@huntclub/design';
import { CLUB_MAP_LAYER_CHOICES, mapStyleIdOf, SECURE_KEYS } from '@huntclub/shared';
import { ADMIN_PATH } from '@huntclub/shared/app';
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
import {
  APP_STYLE_ATTRIBUTE,
  applyAppStyles,
  endFirstPaint,
  FIRST_PAINT_ATTRIBUTE,
  FIRST_PAINT_PAGE_ATTRIBUTE,
  firstPaintShown,
  SHAPE_ROOT_ATTRIBUTES,
  BILLING_PART_ATTRIBUTE,
  BILLING_SHAPE_ATTRIBUTES,
  PLACES_PART_ATTRIBUTE,
  PLACES_ROWS_ATTRIBUTES,
  PLACES_SHAPE_ATTRIBUTES,
} from '../components/firstPaint';
import { STEADY_ATTRIBUTE } from '../components/shapes';
import {
  PLACES_FIRST_PAINT_ROWS,
  PLACES_FIRST_VISIT,
  PLACES_SHAPE_PARTS,
  placesPartAxes,
  placesPartShown,
  rememberPlacesShape,
  type PlacesPartAxes,
  type PlacesShapePart,
} from '../placesShape';
import {
  BILLING_FIRST_VISIT,
  BILLING_NOTICES,
  BILLING_OFFERS,
  BILLING_PLANS,
  BILLING_SHAPE_PARTS,
  billingPartShown,
  type BillingShapePart,
  type BillingShapeState,
} from '../billingShape';
import { CLUB_SHAPE_CLUB, clubShapeKey } from '../clubShape';
import { storedLayerChoices } from '../map/basemap';
import { LAYERS_STORAGE_KEY } from '../map/storedMapStyle';
import { firstPaintCss, firstPaintHtml, firstPaintJs } from '../shell/firstPaintBuild';
import { HOME_PATH, PAGES } from '../shell/routes';
import { MORE_LABEL, TABS } from '../shell/tabBar';

const html = document.documentElement;
const SESSION = SECURE_KEYS.webClubRefreshToken;

/** Runs the first-paint script at `url`, as the browser does in <head>. */
function boot(url: string) {
  history.replaceState(null, '', url);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- runs the generated inline script, as the browser does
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
    const tabs = host.querySelector('[data-slot="shell-skeleton-tabs"]')!.textContent;
    for (const word of [...TABS.map((t) => t.label), MORE_LABEL]) expect(tabs).toContain(word);
    const map = host.querySelector(`[${FIRST_PAINT_PAGE_ATTRIBUTE}="club"] [data-shape="map"]`)!;
    expect(map.hasAttribute(MAP_STYLE_ATTRIBUTE)).toBe(false);
  });

  it('has no inline style or script, which the CSP (style-src and script-src self) refuses', () => {
    expect(markup).not.toMatch(/\sstyle=/);
    expect(markup).not.toMatch(/<script/);
  });

  /** The selectors firstPaintCss shows (display: contents), and those it hides. */
  const rules = () => {
    const [hide, show, pastCount] = firstPaintCss().split('\n');
    return {
      hidden: hide!.replace(/\{display:none\}$/, '').split(','),
      shown: show!.replace(/\{display:contents\}$/, '').split(','),
      pastCount: pastCount!.replace(/\{display:none\}$/, ''),
    };
  };

  /**
   * The parts named by `partAttribute` that the first paint's stylesheet shows with `on` on
   * <html> (attribute to value).
   */
  const cssShows = (partAttribute: string, on: ReadonlyMap<string, string | null>) => {
    const showing = rules().shown.flatMap((selector) => {
      const part = new RegExp(`\\[${partAttribute}="([\\w-]+)"\\]$`).exec(selector)?.[1];
      if (!part) return [];
      const asks = [...selector.matchAll(/^html((?:\[[\w-]+="[\w-]+"\])+)/g)].flatMap(([, list]) =>
        [...list!.matchAll(/\[([\w-]+)="([\w-]+)"\]/g)].map(([, a, v]) => [a!, v!] as const),
      );
      return [{ part, asks }];
    });
    // A part shows only on what the script names: none without a shape.
    expect(showing.filter((s) => s.asks.length === 0)).toEqual([]);
    return new Set(
      showing.filter((s) => s.asks.every(([a, v]) => on.get(a) === v)).map((s) => s.part),
    );
  };

  it('shows only the page the script names', () => {
    const { hidden, shown } = rules();
    expect(hidden).toContain(`[${FIRST_PAINT_PAGE_ATTRIBUTE}]`);
    for (const page of PAGES)
      expect(shown).toContain(
        `html[${FIRST_PAINT_ATTRIBUTE}="${page.path}"] [${FIRST_PAINT_PAGE_ATTRIBUTE}="${page.path}"]`,
      );
  });

  it("draws every part of Billing's placeholder, and shows the ones each remembered shape draws", () => {
    const billing = host.querySelector(`[${FIRST_PAINT_PAGE_ATTRIBUTE}="billing"]`)!;
    const parts = [...billing.querySelectorAll(`[${BILLING_PART_ATTRIBUTE}]`)].map((p) =>
      p.getAttribute(BILLING_PART_ATTRIBUTE),
    );
    expect(parts.sort()).toEqual(Object.keys(BILLING_SHAPE_PARTS).sort());
    expect(rules().hidden).toContain(`[${BILLING_PART_ATTRIBUTE}]`);
    for (const plan of BILLING_PLANS)
      for (const notice of [null, ...BILLING_NOTICES])
        for (const offer of [null, ...BILLING_OFFERS]) {
          const state: BillingShapeState = { plan, notice, offer };
          const on = new Map(
            (Object.keys(BILLING_SHAPE_ATTRIBUTES) as (keyof BillingShapeState)[]).map((axis) => [
              BILLING_SHAPE_ATTRIBUTES[axis] as string,
              state[axis],
            ]),
          );
          const app = (Object.keys(BILLING_SHAPE_PARTS) as BillingShapePart[]).filter((part) =>
            billingPartShown(part, state),
          );
          expect([...cssShows(BILLING_PART_ATTRIBUTE, on)].sort()).toEqual(app.sort());
        }
  });

  it("draws every part of Stands and zones' placeholder, and shows the ones each kept shape draws", () => {
    const places = host.querySelector(`[${FIRST_PAINT_PAGE_ATTRIBUTE}="stands"]`)!;
    const parts = [...places.querySelectorAll(`[${PLACES_PART_ATTRIBUTE}]`)].map((p) =>
      p.getAttribute(PLACES_PART_ATTRIBUTE),
    );
    expect(parts.sort()).toEqual(Object.keys(PLACES_SHAPE_PARTS).sort());
    expect(rules().hidden).toContain(`[${PLACES_PART_ATTRIBUTE}]`);
    for (const admin of [true, false])
      for (const stands of [0, 1, 5])
        for (const zones of [0, 3]) {
          const shape = { admin, stands, zones };
          const axes = placesPartAxes(shape);
          const on = new Map(
            (Object.keys(PLACES_SHAPE_ATTRIBUTES) as (keyof PlacesPartAxes)[]).map((axis) => [
              PLACES_SHAPE_ATTRIBUTES[axis] as string,
              axes[axis],
            ]),
          );
          const app = (Object.keys(PLACES_SHAPE_PARTS) as PlacesShapePart[]).filter((part) =>
            placesPartShown(part, shape),
          );
          expect([...cssShows(PLACES_PART_ATTRIBUTE, on)].sort()).toEqual(app.sort());
        }
  });

  it("shows each table's rows up to its kept count, and all it draws past the most", () => {
    const places = host.querySelector(`[${FIRST_PAINT_PAGE_ATTRIBUTE}="stands"]`)!;
    const { pastCount } = rules();
    // In the document, under <html> and the attributes the script puts on it.
    document.body.append(host);
    for (const table of ['stands', 'zones'] as const) {
      const card = places.querySelector(`[${STEADY_ATTRIBUTE}="${table}"]`)!;
      for (const list of card.querySelectorAll('ul, tbody')) {
        expect(list.children).toHaveLength(PLACES_FIRST_PAINT_ROWS);
        for (const count of [1, 3, 5, PLACES_FIRST_PAINT_ROWS, 40]) {
          html.setAttribute(PLACES_ROWS_ATTRIBUTES[table], String(count));
          const shown = [...list.children].filter((row) => !row.matches(pastCount));
          expect(shown).toHaveLength(Math.min(count, PLACES_FIRST_PAINT_ROWS));
          // The last ones, so the last shown is the list's last child (last: rules hold).
          expect(shown.at(-1)).toBe(list.lastElementChild);
        }
        html.removeAttribute(PLACES_ROWS_ATTRIBUTES[table]);
      }
    }
    host.remove();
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

  /** The Billing shape the script put on <html>. */
  const billingShape = () =>
    Object.fromEntries(
      Object.entries(BILLING_SHAPE_ATTRIBUTES).map(([axis, attribute]) => [
        axis,
        html.getAttribute(attribute),
      ]),
    );

  it('names the Billing shape remembered for the club this device opened last', () => {
    localStorage.setItem(SESSION, 'r');
    localStorage.setItem(CLUB_SHAPE_CLUB, 'club-1');
    localStorage.setItem(
      clubShapeKey('billing', 'club-1'),
      JSON.stringify({ plan: 'none', notice: null, offer: 'paid' }),
    );
    localStorage.setItem(
      clubShapeKey('billing', 'club-2'),
      JSON.stringify({ plan: 'trial', notice: 'trialEnding', offer: null }),
    );
    boot(`${root}#/billing`);
    expect(billingShape()).toEqual({ plan: 'none', notice: null, offer: 'paid' });
    endFirstPaint();
    localStorage.setItem(CLUB_SHAPE_CLUB, 'club-2');
    boot(`${root}#/billing`);
    expect(billingShape()).toEqual({ plan: 'trial', notice: 'trialEnding', offer: null });
  });

  it.each([
    ['nothing remembered', null],
    ['an unreadable shape', '{not json'],
    ['values it does not know', JSON.stringify({ plan: 'gold', notice: 'x', offer: 1 })],
  ])("names the first visit's shape (a paid plan, no notice) for %s", (_, stored) => {
    localStorage.setItem(SESSION, 'r');
    if (stored !== null) {
      localStorage.setItem(CLUB_SHAPE_CLUB, 'club-1');
      localStorage.setItem(clubShapeKey('billing', 'club-1'), stored);
    }
    boot(`${root}#/billing`);
    expect(html.getAttribute(FIRST_PAINT_ATTRIBUTE)).toBe('billing');
    expect(billingShape()).toEqual(BILLING_FIRST_VISIT);
  });

  /** The Stands and zones shape the script put on <html>. */
  const placesShape = () =>
    Object.fromEntries(
      Object.entries({ ...PLACES_SHAPE_ATTRIBUTES, ...rowsOf(PLACES_ROWS_ATTRIBUTES) }).map(
        ([axis, attribute]) => [axis, html.getAttribute(attribute)],
      ),
    );
  const rowsOf = (rows: typeof PLACES_ROWS_ATTRIBUTES) => ({
    standRows: rows.stands,
    zoneRows: rows.zones,
  });

  it("names Stands and zones' kept shape for the club opened last", () => {
    localStorage.setItem(SESSION, 'r');
    rememberPlacesShape('club-1', { admin: false, stands: 0, zones: 5 });
    boot(`${root}#/stands`);
    expect(placesShape()).toEqual({
      role: 'member',
      stands: 'none',
      zones: 'some',
      standRows: '0',
      zoneRows: '5',
    });
  });

  it.each([
    ['nothing kept', null],
    ['an unreadable shape', '{not json'],
    ['values it does not know', JSON.stringify({ admin: 'yes', stands: -1, zones: 1.5 })],
  ])("names the first visit's shape for %s", (_, stored) => {
    localStorage.setItem(SESSION, 'r');
    if (stored !== null) {
      localStorage.setItem(CLUB_SHAPE_CLUB, 'club-1');
      localStorage.setItem(clubShapeKey('places', 'club-1'), stored);
    }
    boot(`${root}#/stands`);
    expect(placesShape()).toEqual({
      role: 'admin',
      stands: 'some',
      zones: 'some',
      standRows: String(PLACES_FIRST_VISIT.stands),
      zoneRows: String(PLACES_FIRST_VISIT.zones),
    });
  });

  it('comes off <html> once React draws', () => {
    localStorage.setItem(SESSION, 'r');
    boot(root);
    endFirstPaint();
    expect(html.hasAttribute(FIRST_PAINT_ATTRIBUTE)).toBe(false);
    expect(html.hasAttribute(MAP_STYLE_ATTRIBUTE)).toBe(false);
    expect(SHAPE_ROOT_ATTRIBUTES).toEqual(
      expect.arrayContaining([
        ...Object.values(BILLING_SHAPE_ATTRIBUTES),
        ...Object.values(PLACES_SHAPE_ATTRIBUTES),
        ...Object.values(PLACES_ROWS_ATTRIBUTES),
      ]),
    );
    for (const attribute of SHAPE_ROOT_ATTRIBUTES) expect(html.hasAttribute(attribute)).toBe(false);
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
