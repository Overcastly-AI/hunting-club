// X01 on the public site: every page, the invite page and the not-found page, with their titles,
// meta, Open Graph and JSON-LD. Nothing to click: the job's budget is 0 / 0.
import { test } from '@playwright/test';
import { JOIN_PAGE, ROUTES } from '../../site/src/routes';
import { expect, expectRenamed, jobTitle } from '../formerName';

test.describe(jobTitle('X01'), () => {
  for (const path of [...ROUTES.map((r) => r.path), JOIN_PAGE.path, '/no-such-page']) {
    test(path, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await expectRenamed(page);
    });
  }
});
