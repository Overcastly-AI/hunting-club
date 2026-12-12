// X01 on the web admin: signed out (sign-in), every admin page over the seeded club, and the
// Checkout return pages. Nothing to click: the job's budget is 0 / 0.
import {
  ADMIN_PAGES,
  ADMIN_PATH,
  adminPageHash,
  CHECKOUT_RETURN_PATHS,
  type AdminPagePath,
} from '@huntclub/shared/app';
import { DEMO_PARAM } from '../../web/src/kit/routes';
import { expect, expectRenamed, jobTitle } from '../formerName';
import { test } from '../fixtures';

test.describe(jobTitle('X01'), () => {
  test('sign-in', async ({ page }) => {
    await page.goto(ADMIN_PATH);
    await expect(page.getByRole('textbox', { name: /email/i })).toBeVisible();
    await expectRenamed(page);
  });

  for (const path of Object.keys(ADMIN_PAGES) as AdminPagePath[]) {
    test(ADMIN_PAGES[path], async ({ page }) => {
      await page.goto(`${ADMIN_PATH}?${DEMO_PARAM}=trial${adminPageHash(path)}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectRenamed(page);
    });
  }

  for (const path of Object.values(CHECKOUT_RETURN_PATHS)) {
    test(path, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectRenamed(page);
    });
  }
});
