// The visit count script (launch order B2) with a stand-in fetch: one page view of a counted page
// on the site's own domain, with no cookies; nothing at all with Do Not Track or Global Privacy
// Control on; /join a bare count. The bundle's size and contents are in bundles.test.ts.
import { PAGE_VIEW_PATH } from '@huntclub/shared/siteAnalytics';
import { sendPageView } from '../analytics/pageView';
import { ENDPOINT } from './fixtures';
import { page, recorder } from './pageViews';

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
});
