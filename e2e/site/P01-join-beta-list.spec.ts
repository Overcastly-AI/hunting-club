import { SITE_FORM_COPY } from '@huntclub/shared/siteForms';
import { siteFormTest } from '../siteForms';

siteFormTest({
  id: 'P01',
  kind: 'waitlist',
  path: '/download',
  form: 'Join the beta list',
  submit: 'Join the beta list',
  first: (form) => form.getByRole('textbox', { name: 'Email' }),
  fill: async (form) => {
    await form.getByRole('textbox', { name: 'Email' }).fill('hunter@example.com');
    await form.getByRole('radio', { name: 'Club admin or president' }).check();
    await form.getByRole('checkbox', { name: SITE_FORM_COPY.consent }).check();
    return { email: 'hunter@example.com', role: 'club_admin', consent: true, source: 'download' };
  },
});
