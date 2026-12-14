// The site-forms handler with in-memory stores: page views (POST /pageview), what it counts and what it logs (the route and the status only).
import { SHARE_REFS } from '@huntclub/shared/shareLinks';
import {
  PAGE_VIEW_LIMITS,
  PAGE_VIEW_PATH,
  PAGE_VIEW_RATE_LIMIT,
} from '@huntclub/shared/siteAnalytics';
import type { FunctionUrlEvent } from '../http';
import { loggedEvents } from '../testing/logs';
import { captureLogs, IP, logs, NOW, post, setUp } from '../testing/siteForms';

captureLogs();

const view = (body: unknown, headers: Record<string, string> = {}, ip = IP): FunctionUrlEvent => ({
  ...post(PAGE_VIEW_PATH, body, ip),
  headers: { 'content-type': 'application/json', ...headers },
});

describe('site forms: page views (POST /pageview)', () => {
  it('counts a view: the page, the linking host and the UTC day, and nothing else', async () => {
    const { send, views } = setUp();
    const res = await send(
      view(
        {
          path: '/features',
          ref: 'www.google.com',
          // Whatever else a caller sends is never kept.
          userAgent: 'Mozilla/5.0',
          ip: IP,
          query: '?utm=x',
          at: NOW.toISOString(),
        },
        { 'user-agent': 'Mozilla/5.0' },
      ),
    );
    expect(res).toEqual({ status: 204, body: null });
    expect(views).toEqual([{ day: '2026-12-11', path: '/features', ref: 'www.google.com' }]);
  });

  it("counts a shared link's allow-listed tag with the view (B3)", async () => {
    const { send, views } = setUp();
    for (const share of SHARE_REFS) {
      expect((await send(view({ path: '/', share }))).status).toBe(204);
    }
    expect(views).toEqual(SHARE_REFS.map((share) => ({ day: '2026-12-11', path: '/', share })));
  });

  it('counts /join bare: no referrer or tag is kept even when one is sent', async () => {
    const { send, views } = setUp();
    expect((await send(view({ path: '/join', ref: 'example.com', share: 'invite' }))).status).toBe(
      204,
    );
    expect(views).toEqual([{ day: '2026-12-11', path: '/join' }]);
  });

  it.each([
    ['DNT: 1', { dnt: '1' }],
    ['Sec-GPC: 1', { 'sec-gpc': '1' }],
    ['both, in any case', { DNT: '1', 'Sec-GPC': '1' }],
  ])('keeps nothing and takes no rate slot when the browser sends %s', async (_, headers) => {
    const { send, views, slots } = setUp();
    const res = await send(view({ path: '/', ref: 'example.com' }, headers));
    expect(res).toEqual({ status: 204, body: null });
    expect(views).toEqual([]);
    expect(slots.size).toBe(0);
  });
});

describe('site forms: page views (POST /pageview)', () => {
  it('counts when the signals say no refusal (DNT: 0, Sec-GPC absent)', async () => {
    const { send, views } = setUp();
    await send(view({ path: '/' }, { dnt: '0' }));
    expect(views).toHaveLength(1);
  });

  it('refuses a page the site does not count, a bad host, a non-object and an oversized body', async () => {
    const { send, views } = setUp();
    for (const body of [
      { path: '/admin' },
      { path: '/features?x=1' },
      { path: '/features', ref: 'not a host' },
      { path: '/features', ref: 'https://example.com/page' },
      // A tag not on the allow-list (B3): refused, never stored.
      { path: '/', share: 'newsletter' },
      { path: '/', share: 'Share' },
      [],
      'nope',
      JSON.stringify({ path: '/', pad: 'x'.repeat(PAGE_VIEW_LIMITS.bodyMaxBytes) }),
    ]) {
      expect((await send(view(body))).status).toBe(400);
    }
    expect(views).toEqual([]);
  });

  it('limits each caller to PAGE_VIEW_RATE_LIMIT views a window (429, not counted)', async () => {
    const { send, views } = setUp();
    for (let i = 0; i < PAGE_VIEW_RATE_LIMIT.max; i += 1) await send(view({ path: '/' }));
    expect((await send(view({ path: '/' }))).status).toBe(429);
    expect(views).toHaveLength(PAGE_VIEW_RATE_LIMIT.max);
    // Another caller is not limited.
    expect((await send(view({ path: '/' }, {}, '198.51.100.7'))).status).toBe(204);
  });

  it('answers 405 for another method, and logs only the route and status', async () => {
    const { send } = setUp();
    expect((await send(post(PAGE_VIEW_PATH, '', IP, 'GET'))).status).toBe(405);
    await send(view({ path: '/pricing', ref: 'facebook.com' }));
    expect(loggedEvents(logs)).toEqual([
      { level: 'info', msg: 'site-forms', route: PAGE_VIEW_PATH, status: 405 },
      { level: 'info', msg: 'site-forms', route: PAGE_VIEW_PATH, status: 204 },
    ]);
    const all = logs.join('\n');
    for (const secret of [IP, '/pricing', 'facebook.com']) expect(all).not.toContain(secret);
  });
});
