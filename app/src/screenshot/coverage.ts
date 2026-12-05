// How much of the map a screenshot's chrome covers, from the app's real layout on the emulator:
// the screen's `uiautomator dump` (React Native gives each view its testID as resource-id) gives
// the map's and the chrome's boxes, and the shared measureCoverage measures them, as the web's
// shoot.ts does with its rendered rects. Read by the screenshot driver for each shot's caption,
// with the check that nothing of the Expo dev client is on screen.
import { formatCoverage, measureCoverage, type CoverageReport, type Rect } from '@huntclub/design';

import type { ShotCoverage } from './shots';

/** The map's own view (the Map tab's and the club map editor's testID). */
export const MAP_TEST_ID = 'map';
/**
 * The chrome over it: on the Map tab the top pill, the icon stack, the compass, the footer line,
 * the legend or the "Not saved" line and the sheet; in the club map editor its pill and its
 * sheet, and at rest its icon group (the Map tab's testID), a legend and Search for a place. A
 * dump holds one screen's.
 */
export const CHROME_TEST_IDS = [
  'map-chrome-pill',
  'map-chrome-stack',
  'map-chrome-footer',
  'map-chrome-sheet',
  'map-chrome-legend',
  'map-chrome-offline',
  'map-chrome-compass',
  'shape-overlay',
  'edit-pill',
  'edit-sheet',
  'place-search',
] as const;

/** One node of a `uiautomator dump`: its resource-id, text, content description and box (px). */
export interface DumpNode {
  id: string | undefined;
  text: string | undefined;
  description: string | undefined;
  bounds: Rect | undefined;
}

const attr = (node: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(node)?.[1];

/** Every node of a `uiautomator dump`, in document order. */
export function dumpNodes(xml: string): DumpNode[] {
  return [...xml.matchAll(/<node\s[^>]*>/g)].map(([node]) => {
    const box = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(attr(node, 'bounds') ?? '');
    const [x0, y0, x1, y1] = (box?.slice(1).map(Number) ?? []) as number[];
    return {
      id: attr(node, 'resource-id') || undefined,
      text: attr(node, 'text') || undefined,
      description: attr(node, 'content-desc') || undefined,
      bounds: box ? { x: x0!, y: y0!, width: x1! - x0!, height: y1! - y0! } : undefined,
    };
  });
}

/** Each resource-id's box in screen px, from a `uiautomator dump` (the first node with it). */
export function dumpRects(xml: string): Map<string, Rect> {
  const rects = new Map<string, Rect>();
  for (const { id, bounds } of dumpNodes(xml))
    if (id && bounds && !rects.has(id)) rects.set(id, bounds);
  return rects;
}

/** Whether a node in a `uiautomator dump` has exactly this text. */
export const textOnScreen = (xml: string, text: string) =>
  dumpNodes(xml).some((node) => node.text === text);

/**
 * What only the Expo dev client draws (expo-dev-menu): its menu's sheet (the build's runtime
 * version, Go home) and its floating Tools button. None of these words is the app's.
 */
export const DEV_CLIENT_MARKERS = {
  text: [/^Runtime version\b/, /^Go home$/],
  description: ['Tools'],
} as const;

/** The dev client's words or buttons on screen in a dump (none when only the app shows). */
export function devClientOnScreen(xml: string): string[] {
  const found = new Set<string>();
  for (const { text, description } of dumpNodes(xml)) {
    if (text && DEV_CLIENT_MARKERS.text.some((marker) => marker.test(text))) found.add(text);
    if (description && (DEV_CLIENT_MARKERS.description as readonly string[]).includes(description))
      found.add(`${description} button`);
  }
  return [...found];
}

/** Whether a dump shows the dev menu itself (Back closes it), not only the Tools button. */
export const devMenuOpen = (xml: string) =>
  dumpNodes(xml).some(({ text }) => !!text && DEV_CLIENT_MARKERS.text.some((m) => m.test(text)));

/**
 * The chrome's coverage of the map in a dump, against the budget for a phone `screenWidth` wide
 * (dp). Null when the map is not in it (a panel's own window in front, or no testID boxes).
 */
export function chromeCoverage(xml: string, screenWidth: number): CoverageReport | null {
  const rects = dumpRects(xml);
  const map = rects.get(MAP_TEST_ID);
  if (!map || map.width <= 0 || map.height <= 0) return null;
  const chrome = CHROME_TEST_IDS.flatMap((id) => rects.get(id) ?? []);
  return measureCoverage(map, chrome, screenWidth);
}

/**
 * A shot's caption with its coverage: "Map at rest: chrome covers 18.3% of the map (budget
 * 20.0%)", "(reported, not budgeted)" for a raised sheet, or why it is not measured. A shot with
 * no `coverage` (not a map) keeps its caption.
 */
export function shotCaption(
  caption: string,
  coverage: ShotCoverage | undefined,
  report: CoverageReport | null,
): string {
  if (coverage === undefined) return caption;
  if (coverage === 'panel')
    return `${caption}: chrome coverage not measured (the panel is a window of its own over the map)`;
  if (report === null) return `${caption}: chrome coverage not measured (no map layout on screen)`;
  const held =
    coverage === 'budget' ? `budget ${formatCoverage(report.budget)}` : 'reported, not budgeted';
  return `${caption}: chrome covers ${formatCoverage(report.fraction)} of the map (${held})`;
}

/**
 * What is wrong with a measured shot: no map layout to measure, or over the budget for a shot
 * held to it. Null when it is fine (or not a measured shot).
 */
export function coverageProblem(
  coverage: ShotCoverage | undefined,
  report: CoverageReport | null,
): string | null {
  if (coverage === undefined || coverage === 'panel') return null;
  if (report === null) return 'chrome coverage not measured: no map layout on screen';
  if (coverage === 'budget' && !report.withinBudget)
    return `map chrome covers ${formatCoverage(report.fraction)}, over the ${formatCoverage(report.budget)} budget`;
  return null;
}
