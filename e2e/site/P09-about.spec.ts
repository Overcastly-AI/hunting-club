// P09 on the public site (launch order S6): a visitor reads /about. Every section shows in its
// order (the founder block left out while its content flag is off), the funding ledger reads the
// club's yearly price, the only address is hello@overcastly.com, the page shows its one beta form,
// nothing scrolls sideways, every link and button outside a sentence is a 48 x 48 tap by its own
// box on a phone (X02's measure), and the page passes axe-core in the daylight and the dark theme
// at both job widths (the projects: 1280 x 800 and 375 x 667), colour contrast included.
import { test } from '@playwright/test';
import { CLUB_PRICING } from '@huntclub/shared';
import { SUPPORT_EMAIL } from '@huntclub/shared/app';
import { axeViolations } from '../axe';
import { ABOUT_HEAD, ABOUT_SECTIONS, FUNDING } from '../../site/src/about';
import { CONTENT_FLAGS } from '../../site/src/contentFlags';
import { PAGE_PATHS } from '../../site/src/routes';
import { ABOUT_SIGN_UP } from '../../site/src/signUps';
import { expect, jobTitle } from '../fixtures';
import { PHONE, smallStandaloneBoxes, smallTargets } from '../tapTargets';

/** The sections the page draws: the founder block only once its text is approved. */
const SECTIONS = Object.values(ABOUT_SECTIONS).filter(
  (id) => CONTENT_FLAGS.aboutFounder || id !== ABOUT_SECTIONS.founder,
);

test.describe(jobTitle('P09'), () => {
  test('every section shows in order, the ledger, the address and one form', async ({ page }) => {
    await page.goto(PAGE_PATHS.about);
    await expect(page.getByRole('heading', { level: 1, name: ABOUT_HEAD.h1 })).toBeVisible();
    const sections = page.locator('main > section');
    expect(await sections.evaluateAll((all) => all.map((s) => s.id))).toEqual(['', ...SECTIONS]);
    for (const id of SECTIONS) {
      const section = page.locator(`main > section#${id}`);
      await section.scrollIntoViewIfNeeded();
      await expect(section.getByRole('heading', { level: 2 }).first()).toBeVisible();
    }
    const ledger = page.locator(`#${ABOUT_SECTIONS.funding} dl`);
    for (const line of FUNDING.ledger) await expect(ledger).toContainText(line.title);
    await expect(ledger).toContainText(CLUB_PRICING.intervals.year.amount);
    const write = page.locator(`#${ABOUT_SECTIONS.contact}`);
    await expect(write.getByRole('link', { name: SUPPORT_EMAIL })).toHaveAttribute(
      'href',
      `mailto:${SUPPORT_EMAIL}`,
    );
    await expect(page.locator('form[data-site-form]')).toHaveCount(1);
    await expect(page.getByRole('form', { name: ABOUT_SIGN_UP.label })).toBeVisible();
    // Nothing wider than the screen, at either width.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });
});

test.describe(`${jobTitle('P09')}: taps`, () => {
  test.use({ viewport: PHONE });

  test('every control a 48 x 48 tap, and every link outside a sentence by its own box', async ({
    page,
  }) => {
    await page.goto(PAGE_PATHS.about);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    expect(await smallStandaloneBoxes(page)).toEqual([]);
  });
});

test.describe(`${jobTitle('P09')}: axe`, () => {
  // The served CSP allows only this origin's scripts (as it should); axe is the test's own script.
  test.use({ bypassCSP: true });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${PAGE_PATHS.about} has no axe violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(PAGE_PATHS.about);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
    });
  }
});
