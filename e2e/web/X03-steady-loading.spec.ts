// X03 on the web admin: a page that waits on the club service (the demo's `slow` scenario: every
// call answers late) shows a placeholder in the page's own shape, never a blank or a spinner, and
// then lands where its placeholder stood (the sidebar's club and account rows exactly so); and a
// page opened from the nav puts focus on its heading, ringed only for a keyboard user. Nothing to
// click to watch a page load: the budget is 0 / 0 (the focus check's clicks are its own).
import { ADMIN_PAGES, ADMIN_PATH, adminPageHash, type AdminPagePath } from '@huntclub/shared/app';
import type { Locator } from '@playwright/test';
import { DEMO_PARAM } from '../../web/src/kit/routes';
import { expect, jobTitle, test } from '../fixtures';
import { SHIFT_MAX, shifted, watchShifts } from '../layoutShift';

const boxOf = async (target: Locator) => {
  await target.waitFor();
  const box = (await target.boundingBox())!;
  return { y: Math.round(box.y), height: Math.round(box.height) };
};

test.describe(jobTitle('X03'), () => {
  for (const path of Object.keys(ADMIN_PAGES) as AdminPagePath[]) {
    test(`${ADMIN_PAGES[path]} on a slow network`, async ({ page, surface }) => {
      await watchShifts(page);
      await page.goto(`${ADMIN_PATH}?${DEMO_PARAM}=slow${adminPageHash(path)}`);
      const loading = page.locator('[data-slot="loading"]');
      // Beside the sidebar: the club's and the account's rows hold their places while /me loads,
      // measured alongside the page's placeholder (/me can answer before that placeholder shows).
      const identities = page.locator('[data-shape="identity"]');
      const [held] = await Promise.all([
        surface === 'W' ? Promise.all([0, 1].map((i) => boxOf(identities.nth(i)))) : [],
        expect(loading.locator('[data-slot="skeleton"]').first()).toBeVisible(),
      ]);
      await expect(page.locator('[data-slot="spinner"]')).toHaveCount(0);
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

// A page opened again: the client cache (queryCache) shows it at once, then refreshes it.
test.describe(jobTitle('X03'), () => {
  test('a page opened again shows what it last loaded at once, never its placeholder, and loads again behind it', async ({
    page,
  }) => {
    const open = (path: AdminPagePath) =>
      page.evaluate((hash) => (window.location.hash = hash), adminPageHash(path));
    const loading = page.locator('[data-slot="loading"]');
    const heading = page.getByRole('heading', { level: 1, name: ADMIN_PAGES.roster });
    await page.goto(`${ADMIN_PATH}?${DEMO_PARAM}=slow${adminPageHash('roster')}`);
    await expect(loading).toHaveCount(0, { timeout: 15_000 });
    // The members, by their row menus (a table on a desktop, a list on a phone).
    const members = page.getByRole('button', { name: /^Actions for / });
    const rows = await members.count();
    expect(rows).toBeGreaterThan(1);
    await open('harvests');
    await expect(page.getByRole('heading', { level: 1, name: ADMIN_PAGES.harvests })).toBeVisible();
    await open('roster');
    await expect(heading).toBeVisible();
    // On arrival, while the slow club service is still answering: the rows, no placeholder.
    expect(await loading.count()).toBe(0);
    expect(await members.count()).toBe(rows);
    await expect(page.locator('[aria-busy="true"][data-slot="loaded"]')).toHaveCount(0, {
      timeout: 15_000,
    });
  });
});
