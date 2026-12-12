// The visit count script (launch order B2) with a stand-in fetch: one page view of a counted page
// on the site's own domain, with no cookies; nothing at all with Do Not Track or Global Privacy
// Control on; /join a bare count. The bundle's size and contents are in bundles.test.ts.
import { WEB_DOMAINS } from '@huntclub/shared/app';
import { PAGE_VIEW_PATH } from '@huntclub/shared/siteAnalytics';
import { type PageViewFetch, type PageViewWindow, sendPageView } from '../analytics/pageView';
import { SITE_FORMS_URL } from '../endpoints';

const ENDPOINT = 'https://forms.example.test';
const HOST = WEB_DOMAINS.dev;

function page(
  pathname: string,
  extra: {
    referrer?: string;
    search?: string;
    navigator?: PageViewWindow['navigator'];
    doNotTrack?: string;
    host?: string;
  } = {},
): PageViewWindow {
  return {
    location: { pathname, search: extra.search ?? '', host: extra.host ?? HOST },
    document: { referrer: extra.referrer ?? '' },
    navigator: extra.navigator ?? {},
    ...(extra.doNotTrack === undefined ? {} : { doNotTrack: extra.doNotTrack }),
  };
}

function recorder() {
  const sent: { url: string; init: Parameters<PageViewFetch>[1] }[] = [];
  const fetch: PageViewFetch = async (url, init) => {
    sent.push({ url, init });
    return {};
  };
  return { sent, fetch };
}

describe('the visit count script', () => {
  it('sends one view: the path and the linking host as JSON, with no cookies and no referrer', () => {
    const { sent, fetch } = recorder();
    const win = page('/pricing/', { referrer: 'https://forum.example.org/thread/12?x=1' });
    expect(sendPageView(win, ENDPOINT, fetch)).toBe(true);
    expect(sent).toEqual([
      {
        url: `${ENDPOINT}${PAGE_VIEW_PATH}`,
        init: {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ path: '/pricing', ref: 'forum.example.org' }),
          credentials: 'omit',
          keepalive: true,
          referrerPolicy: 'no-referrer',
        },
      },
    ]);
  });

  it("sends a shared link's allow-listed tag with the view, and nothing else of the query (B3)", () => {
    const { sent, fetch } = recorder();
    sendPageView(page('/', { search: '?ref=share&fbclid=abc123' }), ENDPOINT, fetch);
    sendPageView(page('/', { search: '?ref=friend-of-dale' }), ENDPOINT, fetch);
    sendPageView(page('/download', { search: '?ref=invite' }), ENDPOINT, fetch);
    sendPageView(page('/join', { search: '?ref=party' }), ENDPOINT, fetch);
    expect(sent.map((s) => s.init.body)).toEqual([
      JSON.stringify({ path: '/', share: 'share' }),
      JSON.stringify({ path: '/' }),
      JSON.stringify({ path: '/download', share: 'invite' }),
      JSON.stringify({ path: '/join' }),
    ]);
  });

  it.each([
    ['navigator.doNotTrack "1"', page('/', { navigator: { doNotTrack: '1' } })],
    ['window.doNotTrack "1"', page('/', { doNotTrack: '1' })],
    ['navigator.globalPrivacyControl', page('/', { navigator: { globalPrivacyControl: true } })],
  ])('sends nothing with %s', (_, win) => {
    const { sent, fetch } = recorder();
    expect(sendPageView(win, ENDPOINT, fetch)).toBe(false);
    expect(sent).toEqual([]);
  });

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
