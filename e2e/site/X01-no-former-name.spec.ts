// X01 on the public site: every page, the invite page and the not-found page, with their titles,
// meta, Open Graph and JSON-LD. Nothing to click: the job's budget is 0 / 0. The not-found page
// is opened as its file: CloudFront serves it for missing paths, the local server does not.
import { test } from '@playwright/test';
import { JOIN_PAGE, NOT_FOUND_PAGE, ROUTES } from '../../site/src/routes';
import { expect, expectRenamed, jobTitle } from '../formerName';

test.describe(jobTitle('X01'), () => {
  for (const path of [...ROUTES.map((r) => r.path), JOIN_PAGE.path, `/${NOT_FOUND_PAGE.file}`]) {
    test(path, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await expectRenamed(page);
    });
  }
});
