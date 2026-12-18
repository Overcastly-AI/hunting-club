// The site-forms handler with in-memory stores: a beta list form's page (launch order S9) is
// counted in the site's visit counts and never stored with the sign-up, the browser's tracking
// signals are honoured, and a count that fails never fails the sign-up.
import { FORM_SOURCE_FIELD, FORM_SOURCES, SITE_FORM_PROBLEMS } from '@huntclub/shared/siteForms';
import type { FunctionUrlEvent } from '../http';
import { createSiteForms } from '../siteForms';
import { loggedEvents } from '../testing/logs';
import { captureLogs, EMAIL, logs, memoryStore, setUp, signUp } from '../testing/siteForms';

captureLogs();

const fromPage = (source: unknown, headers: Record<string, string> = {}): FunctionUrlEvent => {
  const event = signUp({ role: 'hunter', [FORM_SOURCE_FIELD]: source });
  return { ...event, headers: { ...event.headers, ...headers } };
};

describe('site forms: the page a beta list form came from', () => {
  it('counts the page and the UTC day only, and stores the sign-up without it', async () => {
    const { send, waitlist, formSends, views } = setUp();
    // One person per page, each from their own address: more pages than one caller may send in
    // an hour (SITE_FORM_RATE_LIMIT), and a listed address is counted only once.
    for (const [i, source] of FORM_SOURCES.entries()) {
      const email = `p${i}@example.com`;
      const event = signUp({ email, [FORM_SOURCE_FIELD]: source }, `203.0.113.${i + 1}`);
      expect((await send(event)).status).toBe(200);
    }
    expect(formSends).toEqual(FORM_SOURCES.map((source) => ({ day: '2026-12-11', source })));
    expect(views).toEqual([]);
    expect(waitlist.get('p0@example.com')).toEqual({ email: 'p0@example.com', consent: true });
  });

  it('counts a page once per person: a resend of a listed address counts nothing', async () => {
    const { send, waitlist, formSends } = setUp();
    expect((await send(fromPage('pricing'))).status).toBe(200);
    expect((await send(fromPage('pricing'))).status).toBe(200);
    expect(waitlist.size).toBe(1);
    expect(formSends).toEqual([{ day: '2026-12-11', source: 'pricing' }]);
  });

  it('counts nothing for a form with no page (the footer on other pages)', async () => {
    const { send, waitlist, formSends } = setUp();
    expect((await send(signUp())).status).toBe(200);
    expect(waitlist.size).toBe(1);
    expect(formSends).toEqual([]);
  });

  it('stores the sign-up but counts nothing when the browser asks not to be tracked', async () => {
    for (const headers of [{ dnt: '1' }, { 'sec-gpc': '1' }] as Record<string, string>[]) {
      const { send, waitlist, formSends } = setUp();
      expect((await send(fromPage('home', headers))).status).toBe(200);
      expect(waitlist.size).toBe(1);
      expect(formSends).toEqual([]);
    }
  });

  it('refuses a page it does not know, naming the field, and stores and counts nothing', async () => {
    const { send, waitlist, formSends, sends } = setUp();
    const res = await send(fromPage('https://example.com/?email=jo'));
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      error: { code: 'invalid', fields: { [FORM_SOURCE_FIELD]: SITE_FORM_PROBLEMS.choice } },
    });
    expect(JSON.stringify(res.body)).not.toContain('example.com');
    expect([waitlist.size, formSends.length, sends.length]).toEqual([0, 0, 0]);
  });
});

describe('site forms: what is never counted for a page', () => {
  it('never counts a bot that filled the honeypot', async () => {
    const { send, formSends } = setUp();
    const event = signUp({ [FORM_SOURCE_FIELD]: 'home', website: 'https://spam.example' });
    expect((await send(event)).status).toBe(200);
    expect(formSends).toEqual([]);
  });

  it('answers 200 with the sign-up stored when the count fails, and logs no address', async () => {
    const memory = memoryStore();
    const handler = createSiteForms({
      store: memory.store,
      pageViews: {
        ...memory.pageViews,
        countFormSend: async () => {
          throw Object.assign(new Error(`count failed for ${EMAIL}`), { name: 'Throttled' });
        },
      },
      now: memory.now,
    });
    const res = await handler(fromPage('pricing'));
    expect(res.statusCode).toBe(200);
    expect(memory.waitlist.size).toBe(1);
    expect(loggedEvents(logs)).toEqual([
      { level: 'warn', msg: 'form source not counted', error: 'Throttled' },
      { level: 'info', msg: 'site-forms', route: '/waitlist', status: 200 },
    ]);
    expect(logs.join('\n')).not.toContain(EMAIL);
  });
});
