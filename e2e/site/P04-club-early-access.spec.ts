// P04 on the public site: a club admin asks for club early access from /clubs, in the form halfway
// down or the one at the end, each with "Club admin or president" already chosen (launch order
// S4). The same walk as P01: problems inline with focus on the first, then the form sent. And the
// page passes axe-core in a real browser, in the daylight and the dark theme, at both job widths
// (the projects: 1280 x 800 and 375 x 667), colour contrast included (../axe.ts).
import { test } from '@playwright/test';
import { axeViolations } from '../axe';
import { SITE_FORM_COPY, WAITLIST_ROLES } from '@huntclub/shared/siteForms';
import { SIGN_UP_FORMS } from '../../site/src/signUps';
import { PAGE_PATHS } from '../../site/src/routes';
import { jobTitle } from '../fixtures';
import { expect, siteFormTest } from '../siteForms';

for (const [which, { label }] of Object.entries(SIGN_UP_FORMS)) {
  siteFormTest({
    id: 'P04',
    which,
    kind: 'waitlist',
    path: PAGE_PATHS.clubs,
    form: label,
    submit: 'Join the beta list',
    first: (form) => form.getByRole('textbox', { name: 'Email' }),
    fill: async (form) => {
      const role = form.getByRole('radio', { name: WAITLIST_ROLES.club_admin });
      // Already chosen when the page loads: the visitor types the email and ticks the box.
      await expect(role).toBeChecked();
      await form.getByRole('textbox', { name: 'Email' }).fill('president@example.com');
      await form.getByRole('checkbox', { name: SITE_FORM_COPY.consent }).check();
      return { email: 'president@example.com', role: 'club_admin', consent: true, source: 'clubs' };
    },
  });
}

test.describe(`${jobTitle('P04')}: axe`, () => {
  // The served CSP allows only this origin's scripts (as it should); axe is the test's own script.
  test.use({ bypassCSP: true });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the clubs page has no axe violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(PAGE_PATHS.clubs);
      // Lazy pictures loaded, so axe sees the whole page as a visitor scrolling it would.
      for (const img of await page.locator('main img').all()) await img.scrollIntoViewIfNeeded();
      expect(await axeViolations(page)).toEqual([]);
    });
  }
});
