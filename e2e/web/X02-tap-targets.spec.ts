// X02 on the web admin: on a phone (375 px) every control on every admin page, in the More sheet
// and on sign-in takes a 48 x 48 px tap, and so does the skip link once a key brings it up.
// Nothing to click to measure: the budget is 0 / 0 (opening the More sheet is the check's own).
// Run at the phone's size whichever project runs it; axe runs on each page too.
import { ADMIN_PAGES, ADMIN_PATH, adminPageHash, type AdminPagePath } from '@huntclub/shared/app';
import { DEMO_PARAM } from '../../web/src/kit/routes';
import { axeViolations } from '../axe';
import { expect, jobTitle, test } from '../fixtures';
import { PHONE, smallTargets } from '../tapTargets';

test.use({ viewport: PHONE, bypassCSP: true });

/** The operator's account (also a club admin), so the Operator page is there too. */
const openPage = (path: AdminPagePath) =>
  `${ADMIN_PATH}?${DEMO_PARAM}=operator${adminPageHash(path)}`;

test.describe(jobTitle('X02'), () => {
  for (const path of Object.keys(ADMIN_PAGES) as AdminPagePath[]) {
    test(ADMIN_PAGES[path], async ({ page }) => {
      await page.goto(openPage(path));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('[data-slot="loading"]')).toHaveCount(0);
      expect(await smallTargets(page)).toEqual([]);
      expect(await axeViolations(page)).toEqual([]);
    });
  }

  test('the More sheet', async ({ page }) => {
    await page.goto(openPage('club'));
    await page
      .getByRole('navigation', { name: 'Club admin tabs', exact: true })
      .getByRole('button', { name: /^More\b/ })
      .click();
    await expect(page.getByRole('dialog', { name: 'More' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('sign-in, and the skip link on a key press', async ({ page }) => {
    await page.goto(ADMIN_PATH);
    await expect(page.getByRole('textbox', { name: /email/i })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await page.goto(openPage('roster'));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    const box = (await skip.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48);
  });
});
