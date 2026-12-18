// P07 on the public site: a visitor joins the beta list from the form halfway down /features (the
// hunter beta, "Hunter" already chosen) or /pricing (club early access, "Club admin or president"
// already chosen), launch order S9. The same walk as P01: problems inline with focus on the first,
// then the form sent with the page it came from. Each page shows two forms at most: this one and
// the footer's.
import { test } from '@playwright/test';
import { type FormSource, SITE_FORM_COPY, WAITLIST_ROLES } from '@huntclub/shared/siteForms';
import { PAGE_PATHS } from '../../site/src/routes';
import { FEATURES_SIGN_UP, SIGN_UP_FORMS } from '../../site/src/signUps';
import { jobTitle } from '../fixtures';
import { expect, siteFormTest } from '../siteForms';

const MID_PAGE_FORMS = [
  { source: 'features', form: FEATURES_SIGN_UP, email: 'hunter@example.com' },
  { source: 'pricing', form: SIGN_UP_FORMS.middle, email: 'president@example.com' },
] as const satisfies readonly { source: FormSource; form: unknown; email: string }[];

for (const { source, form, email } of MID_PAGE_FORMS) {
  siteFormTest({
    id: 'P07',
    which: source,
    kind: 'waitlist',
    path: PAGE_PATHS[source],
    form: form.label,
    submit: 'Join the beta list',
    first: (f) => f.getByRole('textbox', { name: 'Email' }),
    fill: async (f) => {
      // Already chosen when the page loads: the visitor types the email and ticks the box.
      await expect(f.getByRole('radio', { name: WAITLIST_ROLES[form.role] })).toBeChecked();
      await f.getByRole('textbox', { name: 'Email' }).fill(email);
      await f.getByRole('checkbox', { name: SITE_FORM_COPY.consent }).check();
      return { email, role: form.role, consent: true, source };
    },
  });
}

test.describe(`${jobTitle('P07')}: two forms at most`, () => {
  for (const { source } of MID_PAGE_FORMS) {
    test(`/${source} shows its own form and the footer's, no more`, async ({ page }) => {
      await page.goto(PAGE_PATHS[source]);
      await expect(page.locator('form[data-site-form]')).toHaveCount(2);
    });
  }
});
