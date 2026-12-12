// X03 on the public site: /join never moves while it loads. Its script (which reads the invite and
// picks the state) and its font arrive late here, on purpose; every state's words are in the page
// from the first paint, each holding its place, and the font's stand-in wraps as Archivo does, so
// the page lands where it first drew, for a club invite, a party invite and a broken one. Nothing
// to click: the budget is 0 / 0.
import { expect, test, type Page } from '@playwright/test';
import { JOIN_HEADINGS, joinClubHeading } from '../../site/src/join/states';
import { JOIN_PAGE } from '../../site/src/routes';
import { jobTitle } from '../fixtures';
import { inviteFragment } from '../invites';

/** How late the script and the font arrive, ms. */
const LATE_MS = 800;

/** Nothing moves: no layout shift worth a number (web.dev's good CLS is under 0.1). */
const SHIFT_MAX = 0.001;

async function shiftsOpening(page: Page, href: string, heading: string): Promise<number> {
  await page.addInitScript(() => {
    const total = { value: 0 };
    (window as unknown as { shifts: typeof total }).shifts = total;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number })[])
        total.value += entry.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.route(/\.(js|woff2)$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, LATE_MS));
    await route.continue();
  });
  await page.goto(href);
  await page.evaluate(() => document.fonts.ready);
  // The script has run: the heading says the invite's state.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
  await page.waitForTimeout(LATE_MS);
  return page.evaluate(() => (window as unknown as { shifts: { value: number } }).shifts.value);
}

test.describe(jobTitle('X03'), () => {
  // The sample club invite names its club (make-invites.ts).
  const cases = {
    'a club invite': [() => inviteFragment('club'), joinClubHeading('Oak Ridge')],
    'a party invite': [() => inviteFragment('party'), JOIN_HEADINGS.party],
    'a broken link': [() => '#cs=AAAA', JOIN_HEADINGS.invalid],
    'no invite': [() => '', JOIN_HEADINGS.invalid],
  } as const;
  for (const [what, [fragment, heading]] of Object.entries(cases)) {
    test(`/join with ${what}`, async ({ page }) => {
      const href = `${JOIN_PAGE.path}${fragment()}`;
      expect(await shiftsOpening(page, href, heading)).toBeLessThan(SHIFT_MAX);
    });
  }
});
