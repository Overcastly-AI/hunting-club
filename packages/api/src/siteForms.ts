/**
 * The public site's forms (Lambda Function URL, launch order B1): `POST /waitlist` adds an
 * address to the beta list, `POST /contact` stores a message. No sign-in and no email sent.
 *
 * - Bodies are capped (SITE_FORM_BODY_MAX_BYTES) and validated with the same shared schema the
 *   site's form script uses; anything wrong is a 400 that names the fields, never their values.
 * - A filled honeypot field (a bot) and an address already on the list get the same quiet 200
 *   as a new sign-up, so the answer never tells whether an address is listed.
 * - Rate limit per caller (its IP keyed by the store with the day's salt, club-data rateKey.ts): SITE_FORM_RATE_LIMIT sends per window
 *   across both forms, then 429.
 * - Logs carry the route and the status only: never an address, a name, a message or the IP.
 * - A beta list form names the page it was sent from (FORM_SOURCE_FIELD, launch order S9): that
 *   page is counted in the site's visit counts (unless `DNT: 1` or `Sec-GPC: 1`) and never stored
 *   with the sign-up.
 *
 * `POST /pageview` (launch order B2) counts one view of a site page: no cookies, nothing about
 * the browser. A request with `DNT: 1` or `Sec-GPC: 1` is answered 204 and touches nothing. The
 * body (capped at PAGE_VIEW_LIMITS.bodyMaxBytes) must be a page the site counts and, optionally,
 * the host that linked to it; only pageViewRecord's fields are stored (as counters per day). A
 * caller is limited to PAGE_VIEW_RATE_LIMIT views per window, then 429 and nothing counted.
 */
import type { PageViewStore, SiteFormStore } from '@huntclub/club-data';
import {
  formSendRecord,
  headersRefuseTracking,
  PAGE_VIEW_LIMITS,
  PAGE_VIEW_PATH,
  pageViewRecord,
} from '@huntclub/shared/siteAnalytics';
import { PageViewSchema } from '@huntclub/shared/siteAnalyticsSchema';
import {
  ContactMessageSchema,
  fieldProblems,
  FORM_SOURCE_FIELD,
  type FormSource,
  HONEYPOT_FIELD,
  SITE_FORM_BODY_MAX_BYTES,
  SITE_FORM_ERRORS,
  SITE_FORM_PATHS,
  SITE_FORM_RATE_LIMIT,
  type SiteFormError,
  type SiteFormKind,
  type SiteFormResponse,
  WaitlistSignupSchema,
} from '@huntclub/shared/siteForms';
import {
  type FunctionUrlEvent,
  type FunctionUrlResult,
  type Handler,
  jsonResponse,
  methodOf,
  rawBody,
} from './http';
import { errorFields, log } from './log';

export interface SiteFormsDeps {
  store: SiteFormStore;
  /** The site's visit counts (POST /pageview). */
  pageViews: PageViewStore;
  now?: () => Date;
}

const OK: SiteFormResponse = { ok: true };
/** A page view's answer, counted or not: the same, so it never says whether anything was kept. */
const NOTHING_KEPT: FunctionUrlResult = { statusCode: 204, headers: {}, body: '' };

/** A refusal in the site forms' answer shape (SiteFormResponse). */
export function siteFormFailure(
  code: SiteFormError,
  message: string,
  fields?: Record<string, string>,
): FunctionUrlResult {
  const body: SiteFormResponse = { error: { code, message, ...(fields ? { fields } : {}) } };
  return jsonResponse(SITE_FORM_ERRORS[code], body);
}

const KINDS = Object.entries(SITE_FORM_PATHS) as [SiteFormKind, string][];

/** The form a path names, if any (a trailing slash is the same path). */
const kindOf = (path: string) => KINDS.find(([, p]) => p === path.replace(/\/+$/, ''))?.[0];

/** The body as a JSON object (at most `maxBytes`), or the 400 for it. */
function readBody(
  bytes: Buffer,
  maxBytes = SITE_FORM_BODY_MAX_BYTES,
): { body: Record<string, unknown> } | { refused: FunctionUrlResult } {
  if (bytes.length > maxBytes) {
    return { refused: siteFormFailure('invalid', `body is over ${maxBytes} bytes`) };
  }
  try {
    const body = JSON.parse(bytes.toString('utf8')) as unknown;
    if (body !== null && typeof body === 'object' && !Array.isArray(body)) {
      return { body: body as Record<string, unknown> };
    }
  } catch {
    // Not JSON: the same answer as JSON that is not an object.
  }
  return { refused: siteFormFailure('invalid', 'body must be a JSON object') };
}

/** A bot filled the field people never see. */
const isBot = (body: Record<string, unknown>) => {
  const trap = body[HONEYPOT_FIELD];
  return typeof trap === 'string' && trap.trim() !== '';
};

/**
 * The body checked with the form's shared schema: the problems by field, or how to store it
 * (without the honeypot field or the page it came from) and the page to count it for. `save`
 * resolves to whether anything new was stored: a sign-up for an address already listed stores
 * nothing (the store answers `exists`), so its page is not counted again.
 */
function validated(
  store: SiteFormStore,
  kind: SiteFormKind,
  body: Record<string, unknown>,
): { problems: Record<string, string> } | { save: () => Promise<boolean>; source?: FormSource } {
  if (kind === 'waitlist') {
    const parsed = WaitlistSignupSchema.safeParse(body);
    if (!parsed.success) return { problems: fieldProblems(parsed.error) };
    const { [HONEYPOT_FIELD]: _trap, [FORM_SOURCE_FIELD]: source, ...entry } = parsed.data;
    return { save: async () => (await store.addWaitlistSignup(entry)) === 'added', source };
  }
  const parsed = ContactMessageSchema.safeParse(body);
  if (!parsed.success) return { problems: fieldProblems(parsed.error) };
  const { [HONEYPOT_FIELD]: _trap, ...entry } = parsed.data;
  return {
    save: async () => {
      await store.addContactMessage(entry);
      return true;
    },
  };
}

/**
 * Counts a newly stored form for the page it came from, unless the browser refuses tracking. A count
 * that fails is logged (its error's name only) and never fails the send: the sign-up is stored.
 */
async function countSource(
  deps: SiteFormsDeps,
  at: Date,
  event: FunctionUrlEvent,
  source: FormSource | undefined,
) {
  if (source === undefined || headersRefuseTracking(event.headers ?? {})) return;
  try {
    await deps.pageViews.countFormSend(formSendRecord(source, at));
  } catch (error) {
    log.warn('form source not counted', errorFields(error));
  }
}

/** One form's send: checked, rate limited per caller, stored, then its page counted if new. */
async function handle(
  deps: SiteFormsDeps,
  now: () => Date,
  kind: SiteFormKind,
  event: FunctionUrlEvent,
  caller: string,
) {
  const read = readBody(rawBody(event));
  if ('refused' in read) return read.refused;
  const { body } = read;
  if (isBot(body)) return jsonResponse(200, OK);

  const checked = validated(deps.store, kind, body);
  if ('problems' in checked) {
    return siteFormFailure('invalid', 'some fields need changing', checked.problems);
  }

  const { max, windowMs } = SITE_FORM_RATE_LIMIT;
  const at = now().getTime();
  if ((await deps.store.countSends(caller, new Date(at - windowMs), max)) >= max) {
    return siteFormFailure('rate_limited', 'too many sends; try again later');
  }
  await deps.store.recordSend(caller, new Date(at + windowMs));
  const isNew = await checked.save();
  if (isNew && 'source' in checked) await countSource(deps, now(), event, checked.source);
  return jsonResponse(200, OK);
}

/** One page view, counted unless the browser refuses tracking or the caller is over its limit. */
async function pageView(
  deps: SiteFormsDeps,
  now: () => Date,
  event: FunctionUrlEvent,
  caller: string,
): Promise<FunctionUrlResult> {
  if (headersRefuseTracking(event.headers ?? {})) return NOTHING_KEPT;
  const read = readBody(rawBody(event), PAGE_VIEW_LIMITS.bodyMaxBytes);
  if ('refused' in read) return read.refused;
  const parsed = PageViewSchema.safeParse(read.body);
  if (!parsed.success) return siteFormFailure('invalid', 'not a page the site counts');
  if ((await deps.pageViews.takeRateSlot(caller)) === 'limited') {
    return siteFormFailure('rate_limited', 'too many page views; try again later');
  }
  await deps.pageViews.countPageView(pageViewRecord(parsed.data, now()));
  return NOTHING_KEPT;
}

export function createSiteForms(deps: SiteFormsDeps): Handler {
  const now = deps.now ?? (() => new Date());
  return async (event) => {
    const path = event.rawPath ?? '/';
    const isPageView = path.replace(/\/+$/, '') === PAGE_VIEW_PATH;
    const kind = kindOf(path);
    const route = isPageView ? PAGE_VIEW_PATH : kind ? SITE_FORM_PATHS[kind] : 'unmatched';
    let status = 0;
    try {
      let result: FunctionUrlResult;
      const caller = event.requestContext?.http?.sourceIp ?? 'unknown';
      if (isPageView) {
        result =
          methodOf(event) === 'POST'
            ? await pageView(deps, now, event, caller)
            : siteFormFailure('method_not_allowed', 'use POST');
      } else if (!kind) result = siteFormFailure('not_found', 'no such form');
      else if (methodOf(event) !== 'POST')
        result = siteFormFailure('method_not_allowed', 'use POST');
      else result = await handle(deps, now, kind, event, caller);
      status = result.statusCode;
      return result;
    } catch (error) {
      log.error('unhandled', errorFields(error));
      status = SITE_FORM_ERRORS.internal;
      return siteFormFailure('internal', 'internal');
    } finally {
      // The route's path pattern, never the raw path, the body, the page viewed or the caller.
      log.info('site-forms', { route, status });
    }
  };
}
