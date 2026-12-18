// P08 on the public site (launch order S5): a visitor picks a radio on /radios. Every section shows
// in its order, each radio by name with its labelled price, the comparison table keeps its name and
// fits the screen (it stacks on a phone), the page shows its two beta forms and no more, nothing
// scrolls sideways, and the page passes axe-core in the daylight and the dark theme at both job
// widths (the projects: 1280 x 800 and 375 x 667), colour contrast included (../axe.ts).
import { test } from '@playwright/test';
import { axeViolations } from '../axe';
import {
  approxPrice,
  PRICES_CHECKED,
  RADIO_MODELS,
  RADIOS_H1,
  RADIOS_SECTIONS,
} from '../../site/src/radios';
import { PAGE_PATHS } from '../../site/src/routes';
import { RADIOS_SIGN_UPS } from '../../site/src/signUps';
import { expect, jobTitle } from '../fixtures';

test.describe(jobTitle('P08'), () => {
  test('every section shows in order, every radio with its price, two forms', async ({ page }) => {
    await page.goto(PAGE_PATHS.radios);
    await expect(page.getByRole('heading', { level: 1, name: RADIOS_H1 })).toBeVisible();
    const sections = page.locator('main > section');
    expect(await sections.evaluateAll((all) => all.map((s) => s.id))).toEqual([
      '',
      ...Object.values(RADIOS_SECTIONS),
    ]);
    for (const id of Object.values(RADIOS_SECTIONS)) {
      const section = page.locator(`main > section#${id}`);
      await section.scrollIntoViewIfNeeded();
      await expect(section.getByRole('heading', { level: 2 }).first()).toBeVisible();
    }
    for (const model of RADIO_MODELS) {
      const entry = page.locator(`li#${model.id}`);
      await expect(entry.getByRole('heading', { level: 3, name: model.name })).toBeVisible();
      await expect(entry).toContainText(approxPrice(model));
      await expect(entry).toContainText(PRICES_CHECKED);
    }
    const table = page.getByRole('table', { name: 'The hunter radios side by side' });
    await expect(table).toBeVisible();
    const box = (await table.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await expect(page.locator('form[data-site-form]')).toHaveCount(2);
    for (const form of [RADIOS_SIGN_UPS.middle, RADIOS_SIGN_UPS.bottom]) {
      await expect(page.getByRole('form', { name: form.label })).toBeVisible();
    }
    // Nothing wider than the screen, at either width.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });
});

test.describe(`${jobTitle('P08')}: axe`, () => {
  // The served CSP allows only this origin's scripts (as it should); axe is the test's own script.
  test.use({ bypassCSP: true });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${PAGE_PATHS.radios} has no axe violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(PAGE_PATHS.radios);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
    });
  }
});
