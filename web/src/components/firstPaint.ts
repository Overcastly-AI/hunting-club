// The first paint (UI review 2026-12-09, second pass): index.html carries the admin's loading
// layout itself, written at build time from ShellSkeleton (../shell/firstPaintBuild.tsx), so a
// cold load paints the shell, its tab bar and the page's placeholder before any of the app's
// code has run. A blocking script (firstPaintJs, its own file: the CSP is script-src 'self')
// names the page to show on <html>; React replaces the markup when it mounts.
import { MAP_STYLE_ATTRIBUTE } from '@huntclub/design';
import { createContext } from 'react';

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
 * React has drawn: the first-paint attributes come off <html>, so the map style it named never
 * outlives the markup it was for (each map names its own from then on).
 */
export function endFirstPaint(doc: Document = document): void {
  doc.documentElement.removeAttribute(FIRST_PAINT_ATTRIBUTE);
  doc.documentElement.removeAttribute(MAP_STYLE_ATTRIBUTE);
}
