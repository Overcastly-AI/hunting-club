// The first paint (UI review 2026-12-09, second pass): index.html carries the admin's loading
// layout itself, written at build time from ShellSkeleton (../shell/firstPaintBuild.tsx), so a
// cold load paints the shell, its tab bar and the page's placeholder before any of the app's
// code has run. A blocking script (firstPaintJs, its own file: the CSP is script-src 'self')
// names the page to show on <html>; React replaces the markup when it mounts. Its stylesheet is
// the page's only render-blocking one (UI review 2026-12-09, round 3: the app's stylesheet held
// the first paint behind the app's modules on slow 3G): the app's own stylesheets load without
// blocking (media="print", APP_STYLE_ATTRIBUTE) and come on (applyAppStyles) before React draws.
import { MAP_STYLE_ATTRIBUTE } from '@huntclub/design/cssTokens';
import { createContext } from 'react';
import type { BillingShapeState } from '../billingShape';
import type { PlacesPartAxes } from '../placesShape';

// The shapes' attributes live here, not beside the shapes: the entry reads them (endFirstPaint)
// and must not load the shapes' rules and the club types behind them.
/**
 * On <html>, from the first-paint script: the remembered shape's plan, notice and offer (the
 * first visit's when nothing is remembered). On each first-paint part: its name.
 */
export const BILLING_SHAPE_ATTRIBUTES = {
  plan: 'data-billing-plan',
  notice: 'data-billing-notice',
  offer: 'data-billing-offer',
} as const satisfies Record<keyof BillingShapeState, string>;
export const BILLING_PART_ATTRIBUTE = 'data-billing-part';

/**
 * On <html>, from the first-paint script: the kept shape's role and whether each table has rows
 * (the first visit's when none is kept), and each table's rows (`standRows`, `zoneRows`). On
 * each first-paint part: its name.
 */
export const PLACES_SHAPE_ATTRIBUTES = {
  role: 'data-places-role',
  stands: 'data-places-stands',
  zones: 'data-places-zones',
} as const satisfies Record<keyof PlacesPartAxes, string>;
export const PLACES_ROWS_ATTRIBUTES = {
  stands: 'data-places-stand-rows',
  zones: 'data-places-zone-rows',
} as const;
export const PLACES_PART_ATTRIBUTE = 'data-places-part';

/** The kept pages' shapes on <html> (billingShape.ts, placesShape.ts), from the first-paint script. */
export const SHAPE_ROOT_ATTRIBUTES = [
  ...Object.values(BILLING_SHAPE_ATTRIBUTES),
  ...Object.values(PLACES_SHAPE_ATTRIBUTES),
  ...Object.values(PLACES_ROWS_ATTRIBUTES),
];

/** On <html>: the page whose first-paint placeholder shows (a kept session on the admin's root). */
export const FIRST_PAINT_ATTRIBUTE = 'data-first-paint';

/** On each page's first-paint placeholder in index.html: the page it stands in for. */
export const FIRST_PAINT_PAGE_ATTRIBUTE = 'data-first-paint-page';

/**
 * True while the build renders the first paint: placeholders draw their shapes at once (no
 * run delay: nothing has run yet), and a map's place names no style of its own, so it takes the
 * one the first-paint script put on <html> from this browser's stored choices.
 */
export const InFirstPaint = createContext(false);

/** Whether index.html's placeholder is showing (the first-paint script chose a page). */
export const firstPaintShown = (doc: Document = document): boolean =>
  doc.documentElement.hasAttribute(FIRST_PAINT_ATTRIBUTE);

/**
 * React has drawn: the first-paint attributes come off <html>, so the map style and Billing shape
 * it named never outlive the markup they were for (each map names its own from then on).
 */
export function endFirstPaint(doc: Document = document): void {
  doc.documentElement.removeAttribute(FIRST_PAINT_ATTRIBUTE);
  doc.documentElement.removeAttribute(MAP_STYLE_ATTRIBUTE);
  for (const attribute of SHAPE_ROOT_ATTRIBUTES) doc.documentElement.removeAttribute(attribute);
}

/**
 * On each of the app's own stylesheet links in index.html (first-paint.ts): it loads as
 * media="print", which never blocks rendering, and applyAppStyles turns it on before React
 * draws (no inline handler: the CSP is script-src 'self').
 */
export const APP_STYLE_ATTRIBUTE = 'data-app-style';

/**
 * Turns the app's stylesheets on once each has loaded (or failed), so React never draws before
 * its styles: the first paint's own stylesheet holds only what its placeholder uses. Resolves at
 * once where there are none (`vite dev`, tests).
 */
export function applyAppStyles(doc: Document = document): Promise<void> {
  const links = [...doc.querySelectorAll<HTMLLinkElement>(`link[${APP_STYLE_ATTRIBUTE}]`)];
  return Promise.all(
    links.map(
      (link) =>
        new Promise<void>((done) => {
          const on = () => {
            link.media = 'all';
            done();
          };
          if (link.sheet) return on();
          link.addEventListener('load', on, { once: true });
          link.addEventListener('error', on, { once: true });
        }),
    ),
  ).then(() => undefined);
}
