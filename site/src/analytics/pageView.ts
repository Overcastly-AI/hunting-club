/**
 * The site's visit count (launch order B2): this self-hosted script (./main.ts, on every page and
 * /join) sends one page view to the site-forms Function URL, and nothing else, anywhere. No
 * cookies (credentials omitted), no browser storage, nothing about the browser or the screen:
 * only the page's path, the host of the site that linked here, and a shared link's allow-listed
 * source tag (`?ref=share`, launch order B3) (pageViewFor in @huntclub/shared/siteAnalytics). Nothing at all when the browser has Do Not Track or Global
 * Privacy Control on, and /join is a bare count. Never waits for or shows the answer.
 */
import { PAGE_VIEW_PATH, pageViewFor, type TrackingSignals } from '@huntclub/shared/siteAnalytics';

/** The part of fetch the count uses (the browser's fits). */
export type PageViewFetch = (
  url: string,
  init: {
    method: 'POST';
    headers: Record<string, string>;
    body: string;
    credentials: 'omit';
    keepalive: true;
    referrerPolicy: 'no-referrer';
  },
) => Promise<unknown>;

/** What the count reads of the page: where it is, who linked here, and the browser's signals. */
export interface PageViewWindow {
  readonly location: { readonly pathname: string; readonly search: string; readonly host: string };
  readonly document: { readonly referrer: string };
  readonly navigator: TrackingSignals;
  /** Old Internet Explorer and Safari kept Do Not Track here. */
  readonly doNotTrack?: string | null;
}

/** Sends this page's view, or nothing (see pageViewFor). Returns whether it sent one. */
export function sendPageView(win: PageViewWindow, endpoint: string, fetch: PageViewFetch): boolean {
  if (!endpoint) return false;
  const signals: TrackingSignals = {
    doNotTrack: win.navigator.doNotTrack ?? win.doNotTrack ?? null,
    globalPrivacyControl: win.navigator.globalPrivacyControl === true,
  };
  const view = pageViewFor(
    {
      pathname: win.location.pathname,
      search: win.location.search,
      host: win.location.host,
      referrer: win.document.referrer,
    },
    signals,
  );
  if (!view) return false;
  fetch(`${endpoint}${PAGE_VIEW_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(view),
    credentials: 'omit',
    keepalive: true,
    referrerPolicy: 'no-referrer',
  }).catch(() => {
    // A count that did not arrive is not worth telling anyone about.
  });
  return true;
}
