// X03 on the web admin: a page that waits on the club service (the demo's `slow` scenario: every
// call answers late) shows a placeholder in the page's own shape, never a blank or a spinner, and
// then lands where its placeholder stood (the sidebar's club and account rows exactly so); and a
// page opened from the nav puts focus on its heading, ringed only for a keyboard user. Nothing to
// click to watch a page load: the budget is 0 / 0 (the focus check's clicks are its own).
import { ADMIN_PAGES, ADMIN_PATH, adminPageHash, type AdminPagePath } from '@huntclub/shared/app';
import type { Locator, Page } from '@playwright/test';
import { DEMO_PARAM } from '../../web/src/kit/routes';
import { expect, jobTitle, test } from '../fixtures';

/** Layout shift a page may add as it lands (web.dev's good CLS is under 0.1). */
const SHIFT_MAX = 0.02;

/** Adds up the page's layout shifts from its first paint (none after input). */
const watchShifts = (page: Page) =>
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

const shifted = (page: Page) =>
  page.evaluate(() => (window as unknown as { shifts: { value: number } }).shifts.value);

const boxOf = async (target: Locator) => {
  const box = (await target.boundingBox())!;
  return { y: Math.round(box.y), height: Math.round(box.height) };
};

test.describe(jobTitle('X03'), () => {
  for (const path of Object.keys(ADMIN_PAGES) as AdminPagePath[]) {
    test(`${ADMIN_PAGES[path]} on a slow network`, async ({ page, surface }) => {
      await watchShifts(page);
      await page.goto(`${ADMIN_PATH}?${DEMO_PARAM}=slow${adminPageHash(path)}`);
      const loading = page.locator('[data-slot="loading"]');
      await expect(loading.locator('[data-slot="skeleton"]').first()).toBeVisible();
      await expect(page.locator('[data-slot="spinner"]')).toHaveCount(0);
      // Beside the sidebar: the club's and the account's rows hold their places while /me loads.
      const identities = page.locator('[data-shape="identity"]');
      const held =
        surface === 'W' ? await Promise.all([0, 1].map((i) => boxOf(identities.nth(i)))) : [];
      await expect(loading).toHaveCount(0, { timeout: 15_000 });
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      if (surface === 'W') {
        const rows = [
          page.getByRole('button', { name: /^Switch club:/ }),
          page.getByRole('button', { name: /^Account\b/ }),
        ];
        expect(await Promise.all(rows.map(boxOf))).toEqual(held);
      }
      expect(await shifted(page)).toBeLessThan(SHIFT_MAX);
    });
  }

  test('focus lands on the heading of a page opened from the nav: no ring after a click, a ring from the keyboard', async ({
    admin,
    surface,
  }) => {
    const nav =
      surface === 'W'
        ? admin.getByRole('navigation', { name: 'Club admin', exact: true })
        : admin.getByRole('navigation', { name: 'Club admin tabs', exact: true });
    const ringed = (heading: Locator) =>
      heading.evaluate((el) => el.matches(':focus-visible:not([data-quiet-focus])'));
    await nav.getByRole('link', { name: /^Members\b/ }).click();
    const members = admin.getByRole('heading', { level: 1, name: ADMIN_PAGES.roster });
    await expect(members).toBeFocused();
    expect(await ringed(members)).toBe(false);
    await nav.getByRole('link', { name: /^Harvests\b/ }).focus();
    await admin.keyboard.press('Enter');
    const harvests = admin.getByRole('heading', { level: 1, name: ADMIN_PAGES.harvests });
    await expect(harvests).toBeFocused();
    expect(await ringed(harvests)).toBe(true);
  });
});
