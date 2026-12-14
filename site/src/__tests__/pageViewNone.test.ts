// The visit count script (launch order B2): /join a bare count, nothing for a page not counted or
// off the site's domain, never a throw, and the site-forms Function URL. One view: pageView.test.ts.
import { type PageViewFetch, sendPageView } from '../analytics/pageView';
import { SITE_FORMS_URL } from '../endpoints';
import { ENDPOINT } from './fixtures';
import { page, recorder } from './pageViews';

describe('the visit count script', () => {
  it('sends /join as a bare count: never the fragment, the query or the referrer', () => {
    const { sent, fetch } = recorder();
    sendPageView(page('/join', { referrer: 'https://mail.example.com/' }), ENDPOINT, fetch);
    expect(sent.map((s) => s.init.body)).toEqual([JSON.stringify({ path: '/join' })]);
  });

  it('sends nothing for a page not counted, off the site domain, or with no endpoint', () => {
    const { sent, fetch } = recorder();
    expect(sendPageView(page('/app/'), ENDPOINT, fetch)).toBe(false);
    expect(sendPageView(page('/missing'), ENDPOINT, fetch)).toBe(false);
    expect(sendPageView(page('/', { host: 'localhost:4173' }), ENDPOINT, fetch)).toBe(false);
    expect(sendPageView(page('/'), '', fetch)).toBe(false);
    expect(sent).toEqual([]);
  });

  it('never throws when the count cannot be sent', async () => {
    const failing: PageViewFetch = () => Promise.reject(new TypeError('offline'));
    expect(sendPageView(page('/'), ENDPOINT, failing)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it('sends to the site-forms Function URL', () => {
    expect(SITE_FORMS_URL).toMatch(/^https:\/\/[a-z0-9]+\.lambda-url\.us-east-1\.on\.aws$/);
  });
});
