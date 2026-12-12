import { siteFormTest } from '../siteForms';

siteFormTest({
  id: 'P02',
  kind: 'contact',
  path: '/contact',
  form: 'Send a message',
  submit: 'Send message',
  first: (form) => form.getByRole('textbox', { name: 'Name' }),
  fill: async (form) => {
    const values = {
      name: 'Pat Lowry',
      email: 'pat@example.com',
      message: 'How many radios does a club of twelve need?',
    };
    await form.getByRole('textbox', { name: 'Name' }).fill(values.name);
    await form.getByRole('textbox', { name: 'Email' }).fill(values.email);
    await form.getByRole('textbox', { name: 'Message' }).fill(values.message);
    return values;
  },
});
