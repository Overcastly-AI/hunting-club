// The first paint's cases and what a frame of it reads: the viewports, the steady pages and
// their demo clubs, the frame script, the shared report and the opener the checks share.
import { CLUB_SHAPE_CLUB, CLUB_SHAPE_PREFIX } from '../../src/clubShape';
import {
  APP_STYLE_ATTRIBUTE,
  FIRST_PAINT_ATTRIBUTE,
  FIRST_PAINT_PAGE_ATTRIBUTE,
} from '../../src/components/firstPaint';
import { STEADY_ATTRIBUTE } from '../../src/components/shapes';
import { type DemoScenario } from '../../src/demo/demoScenarios';
import { type Cdp, type Page, THEMES, type Viewport } from './types';

/**
 * The first paint on slow 3G (UI review 2026-12-09, second pass: My club and Billing were blank
 * for 1-2 s until the app's code ran). A kept session's cold load under Chrome's throttling (400
 * ms and 500 Kbps), frames sampled every FRAME_MS from the response: from the first paint until
 * React draws, every frame shows index.html's placeholder (first-paint.ts), never a blank page;
 * the frame about FIRST_PAINT_SAMPLE_MS after the first paint is checked and kept: the shell's
 * tab bar with its real words on a phone, My club's map in its stored style's own ground (Hybrid
 * by default, Topo when stored) under the sheet's header or beside the panel's rows, Billing's
 * cards, and the page in its theme's canvas. React never draws before the app's stylesheets are on
 * (they load without blocking the first paint, which has its own), and Billing's and Stands and
 * zones' cards stand where they land from the first paint on (steadyChecks).
 */
export const SLOW_3G = { latency: 400, kbps: 500 };
export const FRAME_MS = 100;
export const FIRST_PAINT_SAMPLE_MS = 300;
export const FIRST_PAINT_VIEWPORTS: readonly Viewport[] = [
  { name: '375', width: 375, height: 667, touch: true },
  { name: '390', width: 390, height: 844, touch: true },
  { name: '1280', width: 1280, height: 860 },
];
/**
 * The pages whose boxes (STEADY_ATTRIBUTE) stand where they land from the first paint: their
 * names, those whose height is held too, and the demo clubs each is loaded as. Billing (UI review
 * 2026-12-09, round 4): a paid club, one on its free trial (the trial's line), one ending its
 * trial (the line and a notice above the cards), one set not to renew and one past due (notices),
 * and one with no subscription (the offer to subscribe in place of the plan card). Stands and
 * zones: an admin's and a member's page of one, three and five stands (the Zones card under
 * them). Each with its shape kept from its last load (clubShape.ts), where nothing may move, and
 * on a first visit with nothing kept (`firstVisit`): Billing then draws a paid club's shape
 * (BILLING_FIRST_VISIT, UI Director's #346 review, #349: never a blank content area), so its
 * cards must stand where the paid demo club's land (`{ drawsAs: 'active' }`) until the data comes,
 * and may move once then (a club of another shape: reported, accepted in the 2026-12-10 UAT);
 * Stands and zones draws the first visit's shape, which may move once (`mayMove`: measured and
 * reported, not held).
 */
export const STEADY_PAGES = {
  billing: {
    boxes: ['plan', 'invoices'],
    heights: ['plan'],
    loaded: ['active', 'freeTrial', 'trial', 'ending', 'pastDue', 'none'],
    firstVisit: { drawsAs: 'active' },
  },
  stands: {
    boxes: ['stands', 'zones'],
    heights: [],
    loaded: ['oneStand', 'active', 'fiveStands', 'memberOneStand', 'member', 'memberFiveStands'],
    firstVisit: 'mayMove',
  },
} as const satisfies Record<
  string,
  {
    boxes: readonly string[];
    heights: readonly string[];
    loaded: readonly DemoScenario[];
    firstVisit: 'mayMove' | { drawsAs: DemoScenario };
  }
>;
/** Browser storage a page keeps for its placeholder (Billing's shape), read after it loads. */
export const KEPT_FOR_PLACEHOLDER = [CLUB_SHAPE_PREFIX, CLUB_SHAPE_CLUB];
/**
 * The first paint's cases: My club in each theme (and a stored Topo in daylight: the map's place
 * is Topo's paper, not Hybrid's olive), and each STEADY_PAGES page in each theme as each of its
 * demo clubs, whose shape this device remembers from loading it, and on a first visit where the
 * page has one (steadyChecks).
 */
export const FIRST_PAINT_CASES = [
  ...(Object.keys(THEMES) as (keyof typeof THEMES)[]).map((theme) => ({
    path: 'club',
    theme,
    basemap: null as string | null,
    club: null as DemoScenario | null,
    firstVisit: false,
  })),
  { path: 'club', theme: 'light' as const, basemap: 'topo', club: null, firstVisit: false },
  ...(Object.keys(STEADY_PAGES) as SteadyPath[]).flatMap((path) =>
    (Object.keys(THEMES) as (keyof typeof THEMES)[]).flatMap((theme) =>
      STEADY_PAGES[path].loaded.flatMap((club: DemoScenario) =>
        [false, true].map((firstVisit) => ({
          path,
          theme,
          basemap: null,
          club,
          firstVisit,
        })),
      ),
    ),
  ),
];
export interface FirstPaintFrame {
  paintedAt: number | null;
  at: number;
  page: string | null;
  shown: boolean;
  canvas: string;
  map: string | null;
  tabs: string | null;
  rows: number;
  /** The placeholder's steady boxes (STEADY_ATTRIBUTE): each one's top and height. */
  steady: SteadyBoxes;
  react: boolean;
  /** The app's stylesheets are on (APP_STYLE_ATTRIBUTE: media="all"), as React draws. */
  appStyles: boolean;
}
export type SteadyPath = keyof typeof STEADY_PAGES;
export type SteadyFirstVisit = (typeof STEADY_PAGES)[SteadyPath]['firstVisit'];
export const isSteady = (path: string): path is SteadyPath => path in STEADY_PAGES;
/** A page's steady boxes by name, where they stand (null: not drawn). */
export type SteadyBoxes = Record<string, { top: number; height: number } | null>;
/** The visible steady boxes in `root` (the page, or the first paint's placeholder). */
export const STEADY_BOXES = (root: string) => `(() => {
  const boxes = {};
  for (const box of (${root}).querySelectorAll('[${STEADY_ATTRIBUTE}]')) {
    const r = box.getBoundingClientRect();
    if (r.height > 0) boxes[box.getAttribute('${STEADY_ATTRIBUTE}')] = { top: Math.round(r.top), height: Math.round(r.height) };
  }
  return boxes;
})()`;
export const FIRST_PAINT_FRAME = `(() => {
  const vis = (e) => !!e && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0;
  const html = document.documentElement;
  const fp = performance.getEntriesByName('first-paint')[0];
  const appStyles = [...document.querySelectorAll('link[${APP_STYLE_ATTRIBUTE}]')].every((l) => l.media === 'all');
  if (!html) return { paintedAt: fp ? Math.round(fp.startTime) : null, at: Math.round(performance.now()), page: null, shown: false, canvas: '', map: null, tabs: null, rows: 0, steady: {}, react: false, appStyles };
  const page = html.getAttribute(${JSON.stringify(FIRST_PAINT_ATTRIBUTE)});
  const el = page && document.querySelector('[${FIRST_PAINT_PAGE_ATTRIBUTE}="' + page + '"]');
  const map = el && el.querySelector('[data-shape="map"]');
  const tabs = el && el.querySelector('[data-slot="shell-skeleton-tabs"]');
  return {
    paintedAt: fp ? Math.round(fp.startTime) : null,
    at: Math.round(performance.now()),
    page,
    shown: !!el && vis(el.firstElementChild),
    canvas: document.body ? getComputedStyle(document.body).backgroundColor : '',
    map: vis(map) ? getComputedStyle(map).backgroundColor : null,
    tabs: vis(tabs) ? tabs.innerText.replace(/\\s+/g, ' ').trim() : null,
    rows: el ? [...el.querySelectorAll('[data-shape="panel"] [data-shape="row"]')].filter(vis).length : 0,
    steady: el ? ${STEADY_BOXES('el')} : {},
    react: !page && !!document.querySelector('[data-slot="shell-skeleton"], [data-slot="loading"], h1'),
    appStyles,
  };
})()`;
/** `#rrggbb` as the rgb() getComputedStyle reads. */
export const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

/** The first paint's and the steady pages' timings, printed after the run. */
export const firstPaintReport: string[] = [];

/** Opens a fresh context and page at `viewport` (reduced motion, touch on the phones). */
export type OpenFresh = (viewport: Viewport) => Promise<{
  context: {
    addInitScript(script: string): Promise<void>;
    newCDPSession(page: never): Promise<Cdp>;
    close(): Promise<void>;
  };
  page: Page;
}>;
