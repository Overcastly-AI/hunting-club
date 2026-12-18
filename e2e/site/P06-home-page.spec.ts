// P06 on the public site (launch order S2): a visitor reads the home page top to bottom. Every
// section shows in its order (the hero, then HOME_SECTIONS), with its pictures loaded; and the
// home page, and the /download and /pricing pages polished with it, pass axe-core in a real
// browser in the daylight and the dark theme, at both job widths (the projects: 1280 x 800 and
// 375 x 667), colour contrast included (../axe.ts).
import { test } from '@playwright/test';
import { axeViolations } from '../axe';
import { HOME_SECTIONS, PAGE_PATHS } from '../../site/src/routes';
import { expect, jobTitle } from '../fixtures';

test.describe(jobTitle('P06'), () => {
  test('every section shows, in order, each with its heading and its pictures loaded', async ({
    page,
  }) => {
    await page.goto(PAGE_PATHS.home);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const sections = page.locator('main > section');
    await expect(sections).toHaveCount(Object.keys(HOME_SECTIONS).length + 1);
    expect(await sections.evaluateAll((all) => all.map((s) => s.id))).toEqual([
      '',
      ...Object.values(HOME_SECTIONS),
    ]);
    for (const id of Object.values(HOME_SECTIONS)) {
      const section = page.locator(`main > section#${id}`);
      await section.scrollIntoViewIfNeeded();
      await expect(section.getByRole('heading', { level: 2 }).first()).toBeVisible();
      for (const img of await section.locator('img').all()) {
        await img.scrollIntoViewIfNeeded();
        await expect
          .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth))
          .toBeGreaterThan(0);
      }
    }
    // Nothing wider than the screen, at either width.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });
});

test.describe(`${jobTitle('P06')}: axe`, () => {
  // The served CSP allows only this origin's scripts (as it should); axe is the test's own script.
  test.use({ bypassCSP: true });

  for (const colorScheme of ['light', 'dark'] as const) {
    for (const path of [PAGE_PATHS.home, PAGE_PATHS.download, PAGE_PATHS.pricing]) {
      test(`${path} has no axe violations (${colorScheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        for (const img of await page.locator('main img').all()) await img.scrollIntoViewIfNeeded();
        expect(await axeViolations(page)).toEqual([]);
      });
    }
  }
});
