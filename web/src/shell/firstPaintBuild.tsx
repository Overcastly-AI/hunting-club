// Build time only (the Vite plugin ../../first-paint.ts): the admin's first paint, written into
// index.html from the same components the app draws while it loads, and the small script and
// stylesheet that choose which page's placeholder shows before any of the app's code has run.
// Nothing here is retyped: the markup is ShellSkeleton's, the pages are PAGES, the map style is
// mapStyleIdOf over the stored choices and the colours are the token stylesheet's
// (`--map-style-ground` under MAP_STYLE_ATTRIBUTE, the theme's canvas on the page).
import { MAP_STYLE_ATTRIBUTE, THEME_ATTRIBUTE, THEME_NAMES } from '@huntclub/design';
import {
  ADMIN_PATH,
  BASEMAP_LAYER_IDS,
  CLUB_MAP_LAYER_CHOICES,
  mapStyleIdOf,
  parseLayerChoices,
  SECURE_KEYS,
} from '@huntclub/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  BILLING_FIRST_VISIT,
  BILLING_NOTICES,
  BILLING_OFFERS,
  BILLING_PART_ATTRIBUTE,
  BILLING_PLANS,
  BILLING_SHAPE_ATTRIBUTES,
  BILLING_SHAPE_PARTS,
} from '../billingShape';
import {
  CLUB_SHAPE_CLUB,
  CLUB_SHAPE_PREFIX,
  shapePartSelectors,
  type ClubShapePage,
  type ShapePartWhen,
} from '../clubShape';
import { STEADY_ATTRIBUTE } from '../components/shapes';
import {
  PLACES_FIRST_PAINT_ROWS,
  PLACES_FIRST_VISIT,
  PLACES_PART_ATTRIBUTE,
  PLACES_ROWS_ATTRIBUTES,
  PLACES_SHAPE_ATTRIBUTES,
  PLACES_SHAPE_PARTS,
} from '../placesShape';
import {
  FIRST_PAINT_ATTRIBUTE,
  FIRST_PAINT_PAGE_ATTRIBUTE,
  InFirstPaint,
  SHAPE_ROOT_ATTRIBUTES,
} from '../components/firstPaint';
import { LAYERS_STORAGE_KEY, LEGACY_BASEMAP_KEY } from '../map/basemap';
import type { ColorTheme } from '../theme/useColorTheme';
import { HOME_PATH, PAGES } from './routes';
import { ShellSkeleton } from './ShellSkeleton';

/** The web's themes (it offers no red light), as useColorTheme resolves them. */
const WEB_THEMES: readonly ColorTheme[] = ['dark', 'light'];

/**
 * The attributes on <html> that the theme bootstrap and the first-paint script set before the
 * first paint, which its stylesheet's rules may ask for (css-subset.ts keeps them).
 */
export const FIRST_PAINT_ROOT_ATTRIBUTES = [
  THEME_ATTRIBUTE,
  MAP_STYLE_ATTRIBUTE,
  FIRST_PAINT_ATTRIBUTE,
  ...SHAPE_ROOT_ATTRIBUTES,
] as const;

/** Every page's first-paint placeholder, each hidden until the script names its page. */
export function firstPaintHtml(): string {
  return PAGES.map(
    (page) =>
      `<div ${FIRST_PAINT_PAGE_ATTRIBUTE}="${page.path}">${renderToStaticMarkup(
        <InFirstPaint.Provider value>
          <ShellSkeleton path={page.path} />
        </InFirstPaint.Provider>,
      )}</div>`,
  ).join('');
}

/** Each part of a page's parts table, and the selectors that show it (shapePartSelectors). */
const partsShown = (
  table: Readonly<Record<string, ShapePartWhen>>,
  attributes: Readonly<Record<string, string>>,
  partAttribute: string,
) =>
  Object.entries(table).flatMap(([part, when]) =>
    shapePartSelectors(part, when, attributes, partAttribute),
  );

/**
 * Shows the named page's placeholder (display: contents, so the shell lays out as in the app),
 * of Billing's placeholder the parts the remembered shape on <html> names (BillingShape), and of
 * Stands and zones' the parts its kept shape names, each table's rows past its count hidden
 * (PlacesListShape).
 */
export function firstPaintCss(): string {
  const shown = [
    ...PAGES.map(
      (page) =>
        `html[${FIRST_PAINT_ATTRIBUTE}="${page.path}"] [${FIRST_PAINT_PAGE_ATTRIBUTE}="${page.path}"]`,
    ),
    ...partsShown(BILLING_SHAPE_PARTS, BILLING_SHAPE_ATTRIBUTES, BILLING_PART_ATTRIBUTE),
    ...partsShown(PLACES_SHAPE_PARTS, PLACES_SHAPE_ATTRIBUTES, PLACES_PART_ATTRIBUTE),
  ];
  // A table's rows beyond its count, in its stacked list and its table body: the first ones, so
  // the rows shown end at the list's last child, whose bottom border its own last: rule drops
  // (none at 0: its empty state shows instead; at PLACES_FIRST_PAINT_ROWS or more, all of them).
  const pastCount = (Object.entries(PLACES_ROWS_ATTRIBUTES) as [string, string][]).flatMap(
    ([table, attribute]) =>
      Array.from(
        { length: PLACES_FIRST_PAINT_ROWS - 1 },
        (_, i) =>
          `html[${attribute}="${i + 1}"] [${STEADY_ATTRIBUTE}="${table}"] :is(ul,tbody)>:nth-child(-n+${PLACES_FIRST_PAINT_ROWS - i - 1})`,
      ),
  );
  return [
    `[${FIRST_PAINT_PAGE_ATTRIBUTE}],[${BILLING_PART_ATTRIBUTE}],[${PLACES_PART_ATTRIBUTE}]{display:none}`,
    `${shown.join()}{display:contents}`,
    `${pastCount.join()}{display:none}`,
  ].join('\n');
}

/**
 * The map style a club map draws for each stored basemap and style theme in each web theme
 * (`basemap/styleTheme/theme`), from mapStyleIdOf over the parsed choices.
 */
export function firstPaintMapStyles(): Record<string, string> {
  const styles: Record<string, string> = {};
  for (const basemap of BASEMAP_LAYER_IDS)
    for (const styleTheme of [null, ...THEME_NAMES])
      for (const theme of WEB_THEMES)
        styles[`${basemap}/${styleTheme ?? ''}/${theme}`] = mapStyleIdOf(
          parseLayerChoices({ basemap, styleTheme }, CLUB_MAP_LAYER_CHOICES),
          theme,
        );
  return styles;
}

/**
 * The first-paint script's reader of a page's kept shape for the club opened last (clubShape.ts):
 * `g('billing')`, the stored object or {} when there is none or it is unreadable.
 */
function keptShapeJs(): string {
  const json = JSON.stringify;
  return (
    `var k=s.getItem(${json(CLUB_SHAPE_CLUB)});` +
    `function g(p){try{return k&&JSON.parse(s.getItem(${json(CLUB_SHAPE_PREFIX)}+p+':'+k))||{}}catch(e){return {}}}`
  );
}
const page = (name: ClubShapePage) => JSON.stringify(name);

/**
 * The first-paint script's part for Billing: the shape this device last saw for the club it
 * opened last (billingShape.ts, read as parseBillingShape reads it: each of plan, notice and offer
 * one of its own) on <html>, for the first paint's stylesheet to show (firstPaintCss). With no
 * readable shape it names the first visit's (BILLING_FIRST_VISIT: the plan and invoices cards).
 */
function billingShapeJs(): string {
  const json = JSON.stringify;
  const attr = BILLING_SHAPE_ATTRIBUTES;
  return (
    `var h=g(${page('billing')});` +
    `if(${json(BILLING_PLANS)}.indexOf(h.plan)<0)h=${json(BILLING_FIRST_VISIT)};` +
    `d.setAttribute(${json(attr.plan)},h.plan);` +
    `if(${json(BILLING_NOTICES)}.indexOf(h.notice)>=0)d.setAttribute(${json(attr.notice)},h.notice);` +
    `if(${json(BILLING_OFFERS)}.indexOf(h.offer)>=0)d.setAttribute(${json(attr.offer)},h.offer);`
  );
}

/**
 * The first-paint script's part for Stands and zones: the kept shape (read as parsePlacesShape
 * reads it), else the first visit's, on <html>: the role, whether each table has rows, and how
 * many (firstPaintCss).
 */
function placesShapeJs(): string {
  const json = JSON.stringify;
  const attr = PLACES_SHAPE_ATTRIBUTES;
  const rows = PLACES_ROWS_ATTRIBUTES;
  const count = (v: string) => `typeof ${v}=='number'&&${v}>=0&&${v}%1==0`;
  return (
    `var q=g(${page('places')});` +
    `if(typeof q.admin!='boolean'||!(${count('q.stands')})||!(${count('q.zones')}))q=${json(PLACES_FIRST_VISIT)};` +
    `d.setAttribute(${json(attr.role)},q.admin?'admin':'member');` +
    `d.setAttribute(${json(attr.stands)},q.stands?'some':'none');` +
    `d.setAttribute(${json(attr.zones)},q.zones?'some':'none');` +
    `d.setAttribute(${json(rows.stands)},q.stands);d.setAttribute(${json(rows.zones)},q.zones);`
  );
}

/**
 * The first-paint script: a tiny classic script loaded after the theme bootstrap, before the
 * body is parsed. On the admin's root with a kept session (hasKeptSession) and a page it knows
 * (currentPath), it names that page on <html> and the map style this browser will draw
 * (storedLayerChoices in the resolved theme), so the placeholder's map fills with that style's
 * own ground at first paint, and the shapes Billing and Stands and zones kept for the club
 * (billingShapeJs, placesShapeJs). Anything unreadable leaves the page as it was: React draws it.
 */
export function firstPaintJs(): string {
  const json = JSON.stringify;
  const root = ADMIN_PATH.replace(/\/$/, '');
  return (
    `(function(){try{var d=document.documentElement,s=localStorage;` +
    `if(location.pathname.replace(/\\/+$/,'')!==${json(root)}||!s.getItem(${json(SECURE_KEYS.webClubRefreshToken)}))return;` +
    `var p=location.hash.replace(/^#\\/?/,'')||${json(HOME_PATH)};` +
    `if(${json(PAGES.map((page) => page.path))}.indexOf(p)<0)return;` +
    `var c={},r=s.getItem(${json(LAYERS_STORAGE_KEY)});` +
    `if(r===null)c={basemap:s.getItem(${json(LEGACY_BASEMAP_KEY)})};else try{c=JSON.parse(r)||{}}catch(e){}` +
    `var b=${json(BASEMAP_LAYER_IDS)}.indexOf(c.basemap)<0?${json(CLUB_MAP_LAYER_CHOICES.basemap)}:c.basemap;` +
    `var t=${json(THEME_NAMES)}.indexOf(c.styleTheme)<0?${json(CLUB_MAP_LAYER_CHOICES.styleTheme ?? '')}:c.styleTheme;` +
    `var a=d.getAttribute(${json(THEME_ATTRIBUTE)});` +
    `if(${json(WEB_THEMES)}.indexOf(a)<0)a=window.matchMedia&&matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';` +
    `d.setAttribute(${json(MAP_STYLE_ATTRIBUTE)},${json(firstPaintMapStyles())}[b+'/'+t+'/'+a]);` +
    keptShapeJs() +
    billingShapeJs() +
    placesShapeJs() +
    `d.setAttribute(${json(FIRST_PAINT_ATTRIBUTE)},p)}catch(e){}})();\n`
  );
}
