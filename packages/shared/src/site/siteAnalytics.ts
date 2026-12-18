// The public site's visit counts (launch order B2): first-party, with no cookies, no browser
// storage and no fingerprinting. One source for the site's page-view script (it decides whether
// to send, and what), the site-forms Lambda's `POST /pageview` (it checks again and keeps only
// the allowed fields) and the store (club-data siteAnalytics.ts).
//
// What is kept: the page's path, the host of the site that linked to it, the source tag of a shared
// link when it is one of SHARE_REFS (./shareLinks: `?ref=share`), and the UTC day. Never the IP
// address, the user agent, the rest of the query, the fragment, or the time of day. /join (invite
// links carry a radio secret in their fragment) is a bare count: no referrer or tag is sent or kept.
// A beta list form that was sent (launch order S9) adds one to its day's counter for the page it
// was sent from (FORM_SOURCES): only that page name, never the address or any answer.
// Nothing is sent, or kept, when the browser asks not to be tracked (Do Not Track, or Global
// Privacy Control). The app never sends any of this: free users never call our backend.
//
// No zod here: this module is bundled into the small script on every site page, which never
// checks a view. The Lambda's check is ./siteAnalyticsSchema.ts (PageViewSchema).
import { JOIN_PATH, SITE_PAGE_PATHS, WEB_DOMAINS } from '../app';
import { shareRefOf, type ShareRef } from '../shareLinks';
import type { FormSource } from './siteForms';
import type { PageView } from './siteAnalyticsSchema';
import { DAY_MS, HOUR_MS } from '../time';

export type { PageView } from './siteAnalyticsSchema';

/** Path of the page-view route on the site-forms Function URL. */
export const PAGE_VIEW_PATH = '/pageview';

/** The only paths counted: the site's pages and the invite page. Anything else is not sent. */
export const COUNTED_PATHS = [...Object.values(SITE_PAGE_PATHS), JOIN_PATH] as const;
export type CountedPath = (typeof COUNTED_PATHS)[number];

/**
 * The hosts whose pages are counted: the site's own domains. A local preview, a test run or a
 * copy of the site elsewhere sends nothing.
 */
export const COUNTED_HOSTS: readonly string[] = Object.values(WEB_DOMAINS);

/** Paths counted with nothing else: no referrer or tag is sent or kept (their URLs hold invites). */
export const BARE_COUNT_PATHS: readonly CountedPath[] = [JOIN_PATH];

export const PAGE_VIEW_LIMITS = {
  /** Largest body the Lambda reads: a path and a host fit many times over. */
  bodyMaxBytes: 512,
  /** RFC 1035's longest host name. */
  hostMax: 253,
} as const;

/**
 * Page views per caller (its IP keyed with the day's salt, kept only for the window) in a fixed hourly window;
 * more are answered 429 and not counted. More than a person reads, a wall for a script.
 */
export const PAGE_VIEW_RATE_LIMIT = { max: 60, windowMs: HOUR_MS } as const;

/** How long a day's counts are kept: just over a year, to compare a season with the last. */
export const SITE_ANALYTICS_RETENTION_DAYS = 400;
export const SITE_ANALYTICS_RETENTION_MS = SITE_ANALYTICS_RETENTION_DAYS * DAY_MS;

/** A host name as a browser gives it (lower case letters, digits, dots and hyphens). */
export const HOST_PATTERN =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

/** A day's bucket: the UTC calendar day, YYYY-MM-DD (never the time of day). */
export const utcDay = (at: Date) => at.toISOString().slice(0, 10);

/** The `count` UTC days ending on `at`'s day, oldest first (a report's span, none skipped). */
export function utcDaySpan(at: Date, count: number): string[] {
  const today = Date.parse(`${utcDay(at)}T00:00:00.000Z`);
  return Array.from({ length: count }, (_, i) =>
    utcDay(new Date(today - (count - 1 - i) * DAY_MS)),
  );
}

/** What is stored for one view: these fields and nothing else (the allow-list). */
export interface PageViewRecord {
  readonly day: string;
  readonly path: CountedPath;
  /** The linking site's host. */
  readonly ref?: string;
  /** The shared link's source tag (one of SHARE_REFS). */
  readonly share?: ShareRef;
}

/**
 * The stored fields of a checked view, and only them: whatever else arrived is dropped, and a
 * bare-count path (/join) keeps no referrer or tag even if one was sent.
 */
export function pageViewRecord(view: PageView, at: Date): PageViewRecord {
  const record = { day: utcDay(at), path: view.path };
  if (BARE_COUNT_PATHS.includes(view.path)) return record;
  return {
    ...record,
    ...(view.ref === undefined ? {} : { ref: view.ref }),
    ...(view.share === undefined ? {} : { share: view.share }),
  };
}

/** What is counted for one beta list form sent: the day and the page it was sent from, nothing else. */
export interface FormSendRecord {
  readonly day: string;
  readonly source: FormSource;
}

/** The counted fields of a form sent from `source` (never the sign-up's own fields). */
export const formSendRecord = (source: FormSource, at: Date): FormSendRecord => ({
  day: utcDay(at),
  source,
});

/** The browser's tracking signals, as `navigator` (and old Internet Explorer's `window`) has them. */
export interface TrackingSignals {
  readonly doNotTrack?: string | null;
  readonly globalPrivacyControl?: boolean;
}

/** True when the browser asks not to be tracked (Do Not Track or Global Privacy Control): send nothing. */
export const refusesTracking = (signals: TrackingSignals) =>
  signals.doNotTrack === '1' ||
  signals.doNotTrack === 'yes' ||
  signals.globalPrivacyControl === true;

/** The same signals as request headers (`DNT: 1`, `Sec-GPC: 1`): the Lambda keeps nothing. */
export function headersRefuseTracking(headers: Readonly<Record<string, string | undefined>>) {
  const value = (name: string) =>
    Object.entries(headers)
      .find(([key]) => key.toLowerCase() === name)?.[1]
      ?.trim();
  return value('dnt') === '1' || value('sec-gpc') === '1';
}

/** The host of the site that linked here; none for a link from this site, or a non-web one. */
export function referrerHost(referrer: string, ownHost: string): string | undefined {
  if (!referrer) return undefined;
  try {
    const url = new URL(referrer);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
    const host = url.hostname.toLowerCase();
    return host === ownHost.toLowerCase() ? undefined : host;
  } catch {
    return undefined;
  }
}

/** The page a browser is on, as counted ("/features/" is "/features"), or none if not counted. */
export function countedPath(pathname: string): CountedPath | undefined {
  const path = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  return COUNTED_PATHS.find((p) => p === path);
}

/**
 * What the page-view script sends for this page, or nothing: when the browser refuses tracking,
 * the site is not on one of its own domains, or the page is not counted. Only the path, the
 * referrer's host and an allow-listed source tag from the query, never the full URL.
 */
export function pageViewFor(
  page: { pathname: string; search: string; host: string; referrer: string },
  signals: TrackingSignals,
): PageView | undefined {
  if (refusesTracking(signals)) return undefined;
  if (!COUNTED_HOSTS.includes(page.host.toLowerCase())) return undefined;
  const path = countedPath(page.pathname);
  if (!path) return undefined;
  if (BARE_COUNT_PATHS.includes(path)) return { path };
  const ref = referrerHost(page.referrer, page.host);
  const share = shareRefOf(page.search);
  return { path, ...(ref ? { ref } : {}), ...(share ? { share } : {}) };
}
