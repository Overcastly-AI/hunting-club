// X02 on the web admin: on a phone (375 px) every control on every admin page, in the More sheet
// and on sign-in takes a 48 x 48 px tap, and so does the skip link once a key brings it up.
// Nothing to click to measure: the budget is 0 / 0 (opening the More sheet is the check's own).
// Run at the phone's size whichever project runs it; axe runs on each page too. The controls the
// UI review of 2026-12-17 measured under 48 are held to it by their own box and a tap at their
// centre (expectTap): My club's pill and Needs you chip, and the members' names. On My club every
// link and button outside a sentence is held to it by its own box (UI review 2026-12-18).
import { ADMIN_PAGES, ADMIN_PATH, adminPageHash, type AdminPagePath } from '@huntclub/shared/app';
import { DEMO_PARAM } from '../../web/src/kit/routes';
import { axeViolations } from '../axe';
import { expect, jobTitle, test } from '../fixtures';
import { MAP_SLOTS } from '../../web/src/map/slots';
import { expectTap, PHONE, smallStandaloneBoxes, smallTargets } from '../tapTargets';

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

  test("My club's pill and Needs you chip, and the members' names", async ({ page }) => {
    await page.goto(openPage('club'));
    await expect(page.locator('[data-slot="loading"]')).toHaveCount(0);
    await expectTap(page.locator(`[data-slot="${MAP_SLOTS.pill}"]`));
    await expectTap(page.getByRole('button', { name: /\bneeds? you$/ }));
    await page.goto(openPage('roster'));
    await expect(page.locator('[data-slot="loading"]')).toHaveCount(0);
    // Each member's name: the button over their row that opens their sheet.
    const names = page.locator('[role="tabpanel"]:not([hidden]) button[aria-haspopup="dialog"]');
    expect(await names.count()).toBeGreaterThan(1);
    for (const name of await names.all()) await expectTap(name);
  });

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

test.describe(`${jobTitle('X02')}: by their own box`, () => {
  // UI review 2026-12-18: on My club every link and button outside a sentence ("Get the app" in
  // Out now, a kit Button in a line of words) is 48 x 48 by its own box, not only by its hit area.
  test('My club: every link and button outside a sentence by its own box', async ({ page }) => {
    await page.goto(openPage('club'));
    await expect(page.locator('[data-slot="loading"]')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await smallStandaloneBoxes(page)).toEqual([]);
  });
});
