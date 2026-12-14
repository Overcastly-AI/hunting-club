// @vitest-environment jsdom
// The download page's beta list form before the forms are deployed: not open yet, whether the Lambda
// is not configured or its Function URL is not deployed.
import '@huntclub/ui/testing/setup';
import { SITE_FORM_COPY } from '@huntclub/shared/siteForms';
import { FORM_ENDPOINT_ATTR, setUpForm } from '../forms/forms';
import { PAGE_PATHS } from '../routes';
import { fakeFetch, fill, full, load, statusOf, tick } from './formPage';

describe('the download page beta list form', () => {
  it('says the form is not open yet when the Lambda is not configured (503 not_configured)', async () => {
    load(PAGE_PATHS.download);
    const f = full();
    fill(f, 'email', 'jo@example.com');
    tick(f, 'consent');
    // By status and code, whatever the body's words.
    const notConfigured = fakeFetch(503, {
      error: { code: 'not_configured', message: 'anything at all' },
    });
    await setUpForm(f, notConfigured.fetch)();
    expect(statusOf(f)).toBe(SITE_FORM_COPY.notOpen);
    // Another 503 is a failed send.
    await setUpForm(f, fakeFetch(503, { error: { code: 'internal', message: 'x' } }).fetch)();
    expect(statusOf(f)).toBe(SITE_FORM_COPY.failed);
  });

  it('says the form is not open yet when the Function URL is not deployed', async () => {
    load(PAGE_PATHS.download);
    const f = full();
    f.setAttribute(FORM_ENDPOINT_ATTR, '');
    const { fetch, sent } = fakeFetch();
    fill(f, 'email', 'jo@example.com');
    tick(f, 'consent');
    await setUpForm(f, fetch)();
    expect(sent).toEqual([]);
    expect(statusOf(f)).toBe(SITE_FORM_COPY.notOpen);
  });
});
