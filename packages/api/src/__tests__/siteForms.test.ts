// The site-forms handler with in-memory stores: what it answers, what it stores, and what it
// logs (the route and the status only), for the forms and for page views (POST /pageview). The
// stores' DynamoDB keys and TTLs are tested in club-data.
import { SHARE_REFS } from '@huntclub/shared/shareLinks';
import type {
  ContactEntry,
  PageViewStore,
  SiteFormStore,
  WaitlistEntry,
} from '@huntclub/club-data';
import {
  PAGE_VIEW_LIMITS,
  PAGE_VIEW_PATH,
  PAGE_VIEW_RATE_LIMIT,
  type PageViewRecord,
} from '@huntclub/shared/siteAnalytics';
import {
  HONEYPOT_FIELD,
  SITE_FORM_BODY_MAX_BYTES,
  SITE_FORM_ERRORS,
  SITE_FORM_PATHS,
  SITE_FORM_PROBLEMS,
  SITE_FORM_RATE_LIMIT,
} from '@huntclub/shared/siteForms';
import type { FunctionUrlEvent } from '../http';
import { createSiteForms } from '../siteForms';
import { loggedEvents } from '../testing/logs';

const NOW = new Date('2026-12-11T15:00:00.000Z');
const IP = '203.0.113.9';
const EMAIL = 'jo.hunter@example.com';
const MESSAGE = 'Is the beta open for Android?';

/** The store as memory, with every call recorded. */
function memoryStore() {
  const waitlist = new Map<string, WaitlistEntry>();
  const contacts: ContactEntry[] = [];
  const sends: { caller: string; at: number; expiresAt: Date }[] = [];
  let clock = NOW.getTime();
  const store: SiteFormStore = {
    addWaitlistSignup: async (entry) => {
      if (waitlist.has(entry.email)) return 'exists';
      waitlist.set(entry.email, entry);
      return 'added';
    },
    addContactMessage: async (entry) => {
      contacts.push(entry);
    },
    countSends: async (caller, since, max) =>
      Math.min(max, sends.filter((s) => s.caller === caller && s.at > since.getTime()).length),
    recordSend: async (caller, expiresAt) => {
      sends.push({ caller, at: clock, expiresAt });
    },
  };
  // Page views: what was counted (the store's input), and each caller's slots taken.
  const views: PageViewRecord[] = [];
  const slots = new Map<string, number>();
  const pageViews: PageViewStore = {
    takeRateSlot: async (caller) => {
      const taken = slots.get(caller) ?? 0;
      if (taken >= PAGE_VIEW_RATE_LIMIT.max) return 'limited';
      slots.set(caller, taken + 1);
      return 'ok';
    },
    countPageView: async (record) => {
      views.push(record);
    },
  };
  return {
    store,
    pageViews,
    views,
    slots,
    waitlist,
    contacts,
    sends,
    tick: (ms: number) => {
      clock += ms;
    },
    now: () => new Date(clock),
  };
}

const post = (path: string, body: unknown, ip = IP, method = 'POST'): FunctionUrlEvent => ({
  rawPath: path,
  headers: { 'content-type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
  requestContext: { http: { method, sourceIp: ip } },
});

const signUp = (extra: Record<string, unknown> = {}) =>
  post(SITE_FORM_PATHS.waitlist, { email: EMAIL, consent: true, ...extra });

let logs: string[];
beforeEach(() => {
  logs = [];
  jest.spyOn(console, 'log').mockImplementation((line: string) => {
    logs.push(String(line));
  });
});
afterEach(() => jest.restoreAllMocks());

function setUp() {
  const memory = memoryStore();
  const handler = createSiteForms({
    store: memory.store,
    pageViews: memory.pageViews,
    now: memory.now,
  });
  const send = async (event: FunctionUrlEvent) => {
    const res = await handler(event);
    return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as unknown) : null };
  };
  return { ...memory, send };
}

describe('site forms: the beta list', () => {
  it('adds a new address, normalized, with the answers and the ticked box', async () => {
    const { send, waitlist, sends } = setUp();
    const res = await send(
      signUp({ email: ' Jo.Hunter@Example.com ', role: 'both', radio: 'yes', state: 'GA' }),
    );
    expect(res).toEqual({ status: 200, body: { ok: true } });
    expect([...waitlist.values()]).toEqual([
      { email: EMAIL, role: 'both', radio: 'yes', state: 'GA', consent: true },
    ]);
    expect(sends).toHaveLength(1);
    expect(sends[0]!.expiresAt.getTime()).toBe(NOW.getTime() + SITE_FORM_RATE_LIMIT.windowMs);
  });

  it('answers a repeat sign-up the same, quietly, and keeps the first entry', async () => {
    const { send, waitlist } = setUp();
    const first = await send(signUp({ role: 'hunter' }));
    const again = await send(signUp({ email: EMAIL.toUpperCase(), role: 'club_admin' }));
    expect(again).toEqual(first);
    expect(waitlist.size).toBe(1);
    expect(waitlist.get(EMAIL)?.role).toBe('hunter');
  });

  it('answers a bot that filled the honeypot as a success, and stores and counts nothing', async () => {
    const { send, waitlist, sends } = setUp();
    const res = await send(signUp({ [HONEYPOT_FIELD]: 'https://spam.example' }));
    expect(res).toEqual({ status: 200, body: { ok: true } });
    expect(waitlist.size).toBe(0);
    expect(sends).toHaveLength(0);
    // Even when the rest of the body is nonsense: the same answer, so the trap is not revealed.
    const nonsense = await send(post(SITE_FORM_PATHS.waitlist, { [HONEYPOT_FIELD]: 'x' }));
    expect(nonsense.status).toBe(200);
  });

  it('keeps an empty honeypot field as a person sends it', async () => {
    const { send, waitlist } = setUp();
    expect((await send(signUp({ [HONEYPOT_FIELD]: '' }))).status).toBe(200);
    expect(waitlist.get(EMAIL)).not.toHaveProperty(HONEYPOT_FIELD);
  });
});

describe('site forms: contact', () => {
  it('stores a message, trimmed', async () => {
    const { send, contacts } = setUp();
    const res = await send(
      post(SITE_FORM_PATHS.contact, { name: ' Sam ', email: EMAIL, message: ` ${MESSAGE} ` }),
    );
    expect(res).toEqual({ status: 200, body: { ok: true } });
    expect(contacts).toEqual([{ name: 'Sam', email: EMAIL, message: MESSAGE }]);
  });
});

describe('site forms: refusals', () => {
  it('answers 400 to an empty, non-JSON, non-object or over-cap body, storing nothing', async () => {
    const { send, waitlist, sends } = setUp();
    const bodies = [
      '',
      'not json',
      '[1]',
      'null',
      JSON.stringify({ email: 'x'.repeat(SITE_FORM_BODY_MAX_BYTES), consent: true }),
    ];
    for (const body of bodies) {
      const res = await send(post(SITE_FORM_PATHS.waitlist, body));
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'invalid' } });
    }
    expect(waitlist.size).toBe(0);
    expect(sends).toHaveLength(0);
  });

  it('answers 400 naming each field and its problem, never echoing what was sent', async () => {
    const { send } = setUp();
    const res = await send(post(SITE_FORM_PATHS.waitlist, { email: 'jo@', consent: false }));
    expect(res).toEqual({
      status: 400,
      body: {
        error: {
          code: 'invalid',
          message: 'some fields need changing',
          fields: { email: SITE_FORM_PROBLEMS.email, consent: SITE_FORM_PROBLEMS.consent },
        },
      },
    });
    const contact = await send(post(SITE_FORM_PATHS.contact, { email: EMAIL }));
    expect(contact.status).toBe(400);
    expect(JSON.stringify(contact.body)).not.toContain(EMAIL);
  });

  it(`limits each caller to ${SITE_FORM_RATE_LIMIT.max} sends per window across both forms (429)`, async () => {
    const { send, tick, waitlist } = setUp();
    for (let i = 0; i < SITE_FORM_RATE_LIMIT.max - 1; i++) {
      expect((await send(signUp({ email: `p${i}@example.com` }))).status).toBe(200);
    }
    const contact = { name: 'Sam', email: EMAIL, message: MESSAGE };
    expect((await send(post(SITE_FORM_PATHS.contact, contact))).status).toBe(200);
    const limited = await send(signUp({ email: 'late@example.com' }));
    expect(limited).toEqual({
      status: SITE_FORM_ERRORS.rate_limited,
      body: { error: { code: 'rate_limited', message: 'too many sends; try again later' } },
    });
    expect(waitlist.has('late@example.com')).toBe(false);
    // Another caller is not limited; this one is again once the window has passed.
    expect((await send(post(SITE_FORM_PATHS.contact, contact, '198.51.100.7'))).status).toBe(200);
    tick(SITE_FORM_RATE_LIMIT.windowMs);
    expect((await send(signUp({ email: 'late@example.com' }))).status).toBe(200);
  });

  it('answers 404 for another path and 405 for another method', async () => {
    const { send } = setUp();
    expect((await send(post('/admin', {}))).status).toBe(404);
    expect((await send(post(SITE_FORM_PATHS.waitlist, '', IP, 'GET'))).status).toBe(405);
  });

  it('answers 500 when the store fails, naming only the error class in the log', async () => {
    const memory = memoryStore();
    const handler = createSiteForms({
      store: { ...memory.store, addWaitlistSignup: () => Promise.reject(new TypeError(EMAIL)) },
      pageViews: memory.pageViews,
      now: memory.now,
    });
    const res = await handler(signUp());
    expect(res.statusCode).toBe(500);
    expect(logs.join('\n')).toContain('TypeError');
    expect(logs.join('\n')).not.toContain(EMAIL);
  });
});

describe('site forms: logs', () => {
  it('log the route and status of every request, and no address, name, message or IP', async () => {
    const { send } = setUp();
    await send(signUp({ role: 'hunter' }));
    await send(signUp());
    await send(
      post(SITE_FORM_PATHS.contact, { name: 'Sam Hunter', email: EMAIL, message: MESSAGE }),
    );
    await send(post(SITE_FORM_PATHS.waitlist, { email: 'bad@', consent: true }));
    await send(signUp({ [HONEYPOT_FIELD]: 'spam' }));
    expect(loggedEvents(logs)).toEqual([
      { level: 'info', msg: 'site-forms', route: SITE_FORM_PATHS.waitlist, status: 200 },
      { level: 'info', msg: 'site-forms', route: SITE_FORM_PATHS.waitlist, status: 200 },
      { level: 'info', msg: 'site-forms', route: SITE_FORM_PATHS.contact, status: 200 },
      { level: 'info', msg: 'site-forms', route: SITE_FORM_PATHS.waitlist, status: 400 },
      { level: 'info', msg: 'site-forms', route: SITE_FORM_PATHS.waitlist, status: 200 },
    ]);
    const all = logs.join('\n');
    for (const secret of [EMAIL, 'bad@', 'Sam Hunter', MESSAGE, IP, 'spam']) {
      expect(all).not.toContain(secret);
    }
  });
});

describe('site forms: page views (POST /pageview)', () => {
  const view = (
    body: unknown,
    headers: Record<string, string> = {},
    ip = IP,
  ): FunctionUrlEvent => ({
    ...post(PAGE_VIEW_PATH, body, ip),
    headers: { 'content-type': 'application/json', ...headers },
  });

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
