// @vitest-environment jsdom
// The download page's beta list form sending: the answers as JSON to the beta list path, then
// saying you are on the list.
import '@huntclub/ui/testing/setup';
import { SITE_FORM_PATHS } from '@huntclub/shared/siteForms';
import { ENDPOINT } from './fixtures';
import { setUpForm } from '../forms/forms';
import { PAGE_PATHS } from '../routes';
import { doneOf, fakeFetch, fill, full, load, problemOf, tick } from './formPage';

describe('the download page beta list form', () => {
  it('sends the answers as JSON to the beta list path, then says you are on the list', async () => {
    load(PAGE_PATHS.download);
    const f = full();
    const { fetch, sent } = fakeFetch();
    const submit = setUpForm(f, fetch);
    fill(f, 'email', 'jo@example.com');
    tick(f, 'role', 'both');
    tick(f, 'radio', 'not_yet');
    fill(f, 'state', 'GA');
    tick(f, 'consent');
    await submit();
    expect(sent).toEqual([
      {
        url: `${ENDPOINT}${SITE_FORM_PATHS.waitlist}`,
        body: {
          email: 'jo@example.com',
          role: 'both',
          radio: 'not_yet',
          state: 'GA',
          consent: true,
          source: 'download',
        },
      },
    ]);
    expect(f.querySelector<HTMLElement>('[data-form-fields]')!.hidden).toBe(true);
    expect(doneOf(f).hidden).toBe(false);
    expect(document.activeElement).toBe(doneOf(f));
    expect(problemOf(f, 'email').hidden).toBe(true);
  });
});
