// Layout shift for job X03 (docs/JOBS.md), on the web admin and the public site alike: the page's
// shifts added up from its first paint, as Chrome reports them (none counted after input).
import type { Page } from '@playwright/test';

/**
 * A page may move this much as it lands, far under web.dev's good CLS of 0.1: a state or a page
 * drawn late moved it by 0.1 to 0.4. What is left is the font swap, where the stand-in wraps a
 * line differently from Archivo (one line of /join's lede at 375 px in Chromium 159: 0.014).
 */
export const SHIFT_MAX = 0.02;

/** Starts adding up the page's layout shifts; call before the page opens. */
export const watchShifts = (page: Page) =>
  page.addInitScript(() => {
    const total = { value: 0 };
    (window as unknown as { shifts: typeof total }).shifts = total;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[])
        if (!entry.hadRecentInput) total.value += entry.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });

/** The page's layout shift so far. */
export const shifted = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { shifts: { value: number } }).shifts.value);
