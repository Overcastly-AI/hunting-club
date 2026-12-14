// @vitest-environment jsdom
// The download page's beta list form after a refusal: the problems the Lambda names, plain words for
// a limit or a failure, and a refused field with no line on the form.
import '@huntclub/ui/testing/setup';
import { SITE_FORM_COPY, SITE_FORM_PROBLEMS } from '@huntclub/shared/siteForms';
import { setUpForm } from '../forms/forms';
import { PAGE_PATHS } from '../routes';
import { doneOf, fakeFetch, fill, full, load, problemOf, statusOf, tick } from './formPage';

describe('the download page beta list form', () => {
  it('shows the problems the Lambda names, and plain words for a limit or a failure', async () => {
    load(PAGE_PATHS.download);
    const f = full();
    fill(f, 'email', 'jo@example.com');
    tick(f, 'consent');
    const refused = fakeFetch(400, {
      error: { code: 'invalid', message: 'x', fields: { email: SITE_FORM_PROBLEMS.email } },
    });
    await setUpForm(f, refused.fetch)();
    expect(problemOf(f, 'email').textContent).toBe(SITE_FORM_PROBLEMS.email);
    expect(doneOf(f).hidden).toBe(true);
    // Words the form does not know are never shown: the form's own words for a refused field.
    const unknown = fakeFetch(400, {
      error: { code: 'invalid', message: 'x', fields: { email: 'ZodError: invalid_string at 0' } },
    });
    await setUpForm(f, unknown.fetch)();
    expect(problemOf(f, 'email').textContent).toBe(SITE_FORM_COPY.fieldRefused);

    await setUpForm(f, fakeFetch(429).fetch)();
    expect(statusOf(f)).toBe(SITE_FORM_COPY.rateLimited);
    await setUpForm(f, fakeFetch(500, 'oops').fetch)();
    expect(statusOf(f)).toBe(SITE_FORM_COPY.failed);
    await setUpForm(f, () => Promise.reject(new TypeError('offline')))();
    expect(statusOf(f)).toBe(SITE_FORM_COPY.failed);
    expect(f.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
  });

  it("says a refused field with no line on the form in the form's own words", async () => {
    load(PAGE_PATHS.download);
    const f = full();
    fill(f, 'email', 'jo@example.com');
    tick(f, 'consent');
    const refused = fakeFetch(400, {
      error: { code: 'invalid', message: 'x', fields: { nickname: SITE_FORM_PROBLEMS.name } },
    });
    await setUpForm(f, refused.fetch)();
    expect(statusOf(f)).toBe(SITE_FORM_COPY.fieldRefused);
    expect(doneOf(f).hidden).toBe(true);
    // Every refused field with a line: the lines say it, and the status line says nothing more.
    const shown = fakeFetch(400, {
      error: { code: 'invalid', message: 'x', fields: { email: SITE_FORM_PROBLEMS.email } },
    });
    await setUpForm(f, shown.fetch)();
    expect(statusOf(f)).toBe('');
  });
});
