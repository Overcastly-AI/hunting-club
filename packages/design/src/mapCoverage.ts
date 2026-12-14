// How much of the map its chrome covers, against the budget (mapChrome.ts), and what keeps the
// chrome on screen while the map moves.
import { PHONE_VIEWPORTS } from './phones';
import { breakpoints } from './sizes';
import { mapChrome } from './mapChromeSpec';

/** The coverage budget for a map this many px wide. */
export function coverageBudget(viewportWidth: number): number {
  if (viewportWidth >= breakpoints.desktop) return mapChrome.budget.desktop;
  return viewportWidth <= PHONE_VIEWPORTS.sePortrait.width
    ? mapChrome.budget.smallPhone
    : mapChrome.budget.phone;
}

/** A rectangle in px, as `getBoundingClientRect()` and `onLayout` report one. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The fraction (0 to 1) of `viewport` that `overlays` cover. Overlays are clipped to the
 * viewport and where they overlap the area counts once. Empty or zero-size rects add nothing.
 */
export function coveredFraction(viewport: Rect, overlays: readonly Rect[]): number {
  const area = viewport.width * viewport.height;
  if (area <= 0) return 0;
  const right = viewport.x + viewport.width;
  const bottom = viewport.y + viewport.height;
  const clipped = overlays
    .map((r) => ({
      x0: Math.max(viewport.x, r.x),
      y0: Math.max(viewport.y, r.y),
      x1: Math.min(right, r.x + r.width),
      y1: Math.min(bottom, r.y + r.height),
    }))
    .filter((r) => r.x1 > r.x0 && r.y1 > r.y0);
  // Sweep the distinct x edges; in each slab, merge the covered y intervals.
  const xs = [...new Set(clipped.flatMap((r) => [r.x0, r.x1]))].sort((a, b) => a - b);
  let covered = 0;
  for (let i = 0; i + 1 < xs.length; i++) {
    const x0 = xs[i]!;
    const x1 = xs[i + 1]!;
    const spans = clipped
      .filter((r) => r.x0 <= x0 && r.x1 >= x1)
      .map((r) => [r.y0, r.y1] as const)
      .sort((a, b) => a[0] - b[0]);
    let height = 0;
    let top = -Infinity;
    let end = -Infinity;
    for (const [y0, y1] of spans) {
      if (y0 > end) {
        height += end - top > 0 ? end - top : 0;
        top = y0;
        end = y1;
      } else if (y1 > end) end = y1;
    }
    height += end - top > 0 ? end - top : 0;
    covered += height * (x1 - x0);
  }
  return covered / area;
}

/**
 * How a screenshot holds its map chrome's coverage: to the budget (the run fails above it: at
 * rest, drawing, placing a stand) or reported only (a raised sheet or an open panel, over the
 * budget by design). The web's shoot and the app's screenshot job both use it.
 */
export type CoverageCheck = 'budget' | 'report';

/** A coverage measurement against the budget for that width. */
export interface CoverageReport {
  fraction: number;
  budget: number;
  withinBudget: boolean;
}

/**
 * `coveredFraction` checked against the budget for the screen: `screenWidth` is the window's
 * width (1280 on a desktop whose map sits beside a rail and a panel), the map's own by default.
 */
export function measureCoverage(
  viewport: Rect,
  overlays: readonly Rect[],
  screenWidth: number = viewport.width,
): CoverageReport {
  const fraction = coveredFraction(viewport, overlays);
  const budget = coverageBudget(screenWidth);
  return { fraction, budget, withinBudget: fraction <= budget };
}

/** `0.1834` → `"18.3%"`, for test messages and PR reports. */
export const formatCoverage = (fraction: number) => `${(fraction * 100).toFixed(1)}%`;

/** What keeps the chrome on screen while the map moves. */
export interface ChromePinInput {
  now: number;
  /** When the overdue alert goes out (sunset plus the club's grace), if known. */
  overdueAt?: number | undefined;
  /** An alert (Ask for a Hand, overdue) is open. */
  alertActive?: boolean | undefined;
  /** The mesh has gone quiet (no radio heard). */
  meshQuiet?: boolean | undefined;
}

/**
 * Whether the chrome stays pinned (never auto-hides): during an active alert, while the mesh is
 * quiet, and from `pinBeforeOverdueMs` before an overdue time until it has passed.
 */
export function chromePinned(input: ChromePinInput): boolean {
  if (input.alertActive || input.meshQuiet) return true;
  const at = input.overdueAt;
  if (at === undefined || !Number.isFinite(at)) return false;
  return input.now >= at - mapChrome.autoHide.pinBeforeOverdueMs && input.now <= at;
}

/** Whether two rects overlap (touching edges do not). */
export const rectsOverlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
