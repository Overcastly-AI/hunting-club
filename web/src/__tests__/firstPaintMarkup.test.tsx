// The first paint's markup (UI review 2026-12-09, second pass): index.html carries the loading
// layout itself, and its stylesheet shows the page, and the parts of its shape, the script names.
// The script: firstPaint.test.tsx; the hand-over to React: firstPaintHandover.test.tsx.
import { MAP_STYLE_ATTRIBUTE } from '@huntclub/design';
import {
  FIRST_PAINT_ATTRIBUTE,
  FIRST_PAINT_PAGE_ATTRIBUTE,
  BILLING_PART_ATTRIBUTE,
  BILLING_SHAPE_ATTRIBUTES,
  PLACES_PART_ATTRIBUTE,
  PLACES_ROWS_ATTRIBUTES,
  PLACES_SHAPE_ATTRIBUTES,
} from '../components/firstPaint';
import { STEADY_ATTRIBUTE } from '../components/shapes';
import {
  PLACES_FIRST_PAINT_ROWS,
  PLACES_SHAPE_PARTS,
  placesPartAxes,
  placesPartShown,
  type PlacesPartAxes,
  type PlacesShapePart,
} from '../placesShape';
import {
  BILLING_NOTICES,
  BILLING_OFFERS,
  BILLING_PLANS,
  BILLING_SHAPE_PARTS,
  billingPartShown,
  type BillingShapePart,
  type BillingShapeState,
} from '../billingShape';
import { firstPaintCss, firstPaintHtml } from '../shell/firstPaintBuild';
import { PAGES } from '../shell/routes';
import { MORE_LABEL, TABS } from '../shell/tabBar';

const html = document.documentElement;

const markup = firstPaintHtml();
const host = document.createElement('div');
host.innerHTML = markup;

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

describe('first paint markup', () => {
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

  it('shows only the page the script names', () => {
    const { hidden, shown } = rules();
    expect(hidden).toContain(`[${FIRST_PAINT_PAGE_ATTRIBUTE}]`);
    for (const page of PAGES)
      expect(shown).toContain(
        `html[${FIRST_PAINT_ATTRIBUTE}="${page.path}"] [${FIRST_PAINT_PAGE_ATTRIBUTE}="${page.path}"]`,
      );
  });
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
