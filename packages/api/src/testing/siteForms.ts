// The site-forms handler over in-memory stores, shared by its tests: the stores record every
// call, `setUp` sends events and parses the answers, and `captureLogs` keeps what was logged.
import type {
  ContactEntry,
  PageViewStore,
  SiteFormStore,
  WaitlistEntry,
} from '@huntclub/club-data';
import {
  type FormSendRecord,
  PAGE_VIEW_RATE_LIMIT,
  type PageViewRecord,
} from '@huntclub/shared/siteAnalytics';
import { SITE_FORM_PATHS } from '@huntclub/shared/siteForms';
import type { FunctionUrlEvent } from '../http';
import { createSiteForms } from '../siteForms';

export const NOW = new Date('2026-12-11T15:00:00.000Z');
export const IP = '203.0.113.9';
export const EMAIL = 'jo.hunter@example.com';
export const MESSAGE = 'Is the beta open for Android?';

/** The visit counts as memory: what was counted (the store's input), and each caller's slots taken. */
function memoryPageViews() {
  const views: PageViewRecord[] = [];
  const formSends: FormSendRecord[] = [];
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
    countFormSend: async (record) => {
      formSends.push(record);
    },
  };
  return { pageViews, views, formSends, slots };
}

/** The store as memory, with every call recorded. */
export function memoryStore() {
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
  return {
    store,
    ...memoryPageViews(),
    waitlist,
    contacts,
    sends,
    tick: (ms: number) => {
      clock += ms;
    },
    now: () => new Date(clock),
  };
}

export const post = (path: string, body: unknown, ip = IP, method = 'POST'): FunctionUrlEvent => ({
  rawPath: path,
  headers: { 'content-type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
  requestContext: { http: { method, sourceIp: ip } },
});

export const signUp = (extra: Record<string, unknown> = {}, ip = IP) =>
  post(SITE_FORM_PATHS.waitlist, { email: EMAIL, consent: true, ...extra }, ip);

/** The lines the handler logged in the current test (see `captureLogs`). */
export let logs: string[];

/** Collects each test's console lines in `logs`, restoring every mock after it. */
export function captureLogs(): void {
  beforeEach(() => {
    logs = [];
    jest.spyOn(console, 'log').mockImplementation((line: string) => {
      logs.push(String(line));
    });
  });
  afterEach(() => jest.restoreAllMocks());
}

export function setUp() {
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
