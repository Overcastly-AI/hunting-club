// P04 on the public site: a club admin asks for club early access from /clubs, in the form halfway
// down or the one at the end, each with "Club admin or president" already chosen (launch order
// S4). The same walk as P01: problems inline with focus on the first, then the form sent.
import { SITE_FORM_COPY, WAITLIST_ROLES } from '@huntclub/shared/siteForms';
import { SIGN_UP_FORMS } from '../../site/src/clubs';
import { PAGE_PATHS } from '../../site/src/routes';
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
      return { email: 'president@example.com', role: 'club_admin', consent: true };
    },
  });
}
