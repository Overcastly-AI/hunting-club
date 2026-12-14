// The visit count tests' stand-ins: a page on the site's own domain, and a fetch that records.

import { WEB_DOMAINS } from '@huntclub/shared/app';
import { type PageViewFetch, type PageViewWindow } from '../analytics/pageView';
export const HOST = WEB_DOMAINS.dev;

export function page(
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

export function recorder() {
  const sent: { url: string; init: Parameters<PageViewFetch>[1] }[] = [];
  const fetch: PageViewFetch = async (url, init) => {
    sent.push({ url, init });
    return {};
  };
  return { sent, fetch };
}
