// The dev deployment the smoke checks run against in tests: its URLs, the pages a healthy
// deployment serves, and a fake fetch that answers like it (one URL can be broken per test).
import {
  ADMIN_PATH,
  API_PATHS,
  APP_NAME,
  BUILD_VERSION_URL,
  WEB_PAGE_PATHS,
} from '@huntclub/shared';
import {
  JOIN_PAGE,
  NOT_FOUND_PAGE,
  ROUTES,
  sitemapXml,
  SITEMAP_FILE,
  THEME_COLOR,
} from '@huntclub/site/routes';
import { NAV_LINKS } from '@huntclub/site/links';
import { SITE_FORM_PATHS } from '@huntclub/shared/siteForms';
import { OPENFREEMAP_TILEJSON, tileHostName, viaTileHost } from '@huntclub/shared/tileHost';
import { dev } from '../config/dev';
import { cloudFor } from '../src/cloud';
import { SMOKE_REDIRECTS } from '../src/smoke/checks/redirects';
import type { SmokeFetch } from '../src/smoke/context';
import {
  contentSecurityPolicy,
  PERMISSIONS_POLICY,
  REFERRER_POLICY,
} from '../src/security-headers';
import { NOINDEX_HEADER, robotsTxt } from '../src/web-pages';
import { wellKnownFiles } from '../src/well-known';

export const SITE = `https://${dev.domainName}`;
/** A site forms' Function URL (a fixed fake, so the test does not follow the real dev one). */
export const FORMS = 'https://forms123.lambda-url.us-east-1.on.aws';
export const CLOUD = { ...cloudFor(dev), siteFormsUrl: FORMS };
export const FORMS_WAITLIST = `${FORMS}${SITE_FORM_PATHS.waitlist}`;
/** The head the site's Shell writes, then one H1. */
export const HOME = [
  `<!doctype html><head><title>${APP_NAME}</title>`,
  '<meta name="description" content="Off-grid hunting.">',
  `<meta name="theme-color" content="${THEME_COLOR.dark}" media="(prefers-color-scheme: dark)">`,
  '<link rel="icon" href="/favicon.ico" sizes="48x48">',
  '<link rel="icon" type="image/svg+xml" href="/favicon.svg">',
  `<meta property="og:image" content="${SITE}/og/home.png"/>`,
  '<script type="application/ld+json">{"@type":"SoftwareApplication"}</script>',
  '<script src="/assets/forward-abc.js"></script>',
  `</head><body><h1>${APP_NAME}</h1></body>`,
].join('');
/** The admin's page (web/dist index.html under ADMIN_PATH). */
export const ADMIN = '<!doctype html><head><title>Club admin</title></head><div id="root"></div>';
export const NOT_FOUND = [
  `<!doctype html><head><title>${NOT_FOUND_PAGE.title}</title></head><body><header>`,
  ...NAV_LINKS.map((l) => `<a href="${l.href}">${l.label}</a>`),
  `</header><main><a href="/">Home</a><a href="${ADMIN_PATH}">Sign in</a></main>`,
  '<footer></footer></body>',
].join('');
export const ADMIN_PATHS = [ADMIN_PATH, ...WEB_PAGE_PATHS];
export const HTML = { 'content-type': 'text/html' };
/** The security headers a healthy deployment sends (security-headers.ts). */
export const SECURITY = {
  'content-security-policy': contentSecurityPolicy(dev, CLOUD),
  [PERMISSIONS_POLICY.header.toLowerCase()]: PERMISSIONS_POLICY.value,
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'strict-transport-security': 'max-age=31536000',
};
export const PAGE = { ...HTML, ...SECURITY, 'referrer-policy': REFERRER_POLICY.site };
export const JOIN_SCRIPT = '/assets/join-abc.js';
export const TILE_HOST = `https://${tileHostName(dev.domainName)}`;
export const TILE_JSON_URL = viaTileHost(OPENFREEMAP_TILEJSON.upstream, TILE_HOST);
/** OpenFreeMap's tile template for one weekly build. */
export const UPSTREAM_TILES = `${OPENFREEMAP_TILEJSON.upstream}/20261122_1_pt/{z}/{x}/{y}.pbf`;
/** Our TileJSON copy as the mirror Lambda writes it: tiles on the tile host. */
export const tileJson = (tile = viaTileHost(UPSTREAM_TILES, TILE_HOST)) =>
  JSON.stringify({ tilejson: '3.0.0', tiles: [tile] });

/** S3's answer to the tile host's root without s3:ListBucket. */
export const ACCESS_DENIED =
  '<Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>';

type Init = Parameters<SmokeFetch>[1] & {};
type Reply = (status: number, body?: string, headers?: Record<string, string>) => SmokeAnswer;
type SmokeAnswer = Awaited<ReturnType<SmokeFetch>>;
/** One part of the deployment: its answer to `url`, or undefined when the URL is not its own. */
type Route = (url: string, init: Init, reply: Reply) => SmokeAnswer | undefined;

/** The site's pages: home, the invite page and its script, routes, admin paths, redirects. */
const sitePages: Route = (url, _init, reply) => {
  if (url === `${SITE}/`) {
    return reply(200, HOME, { ...PAGE, 'x-robots-tag': NOINDEX_HEADER.value });
  }
  if (url === `${SITE}${JOIN_PAGE.path}`) {
    const page = `<title>${JOIN_PAGE.title}</title><meta name="robots" content="noindex"/><script type="module" src="${JOIN_SCRIPT}"></script>`;
    return reply(200, page, { ...PAGE, 'referrer-policy': REFERRER_POLICY.join });
  }
  if (url === `${SITE}${JOIN_SCRIPT}` || url === `${SITE}/assets/forward-abc.js`)
    return reply(200, '', { 'content-type': 'text/javascript' });
  const route = ROUTES.find((r) => r.path !== '/' && url === `${SITE}${r.path}`);
  if (route) return reply(200, `<title>${route.title}</title><h1>Page</h1>`, HTML);
  if (ADMIN_PATHS.some((p) => url === `${SITE}${p}`)) return reply(200, ADMIN, PAGE);
  const redirect = Object.entries(SMOKE_REDIRECTS).find(([from]) => url === `${SITE}${from}`);
  if (redirect) return reply(301, '', { location: redirect[1] });
  return undefined;
};

/** The site's files: the admin version, sitemap, icons, share card, robots.txt, well-known. */
const siteFiles: Route = (url, _init, reply) => {
  if (url === `${SITE}${BUILD_VERSION_URL}`) {
    return reply(200, '{"buildId":"b1"}', { 'cache-control': 'no-cache' });
  }
  if (url === `${SITE}/${SITEMAP_FILE}`) {
    return reply(200, sitemapXml('2026-11-26'), { 'content-type': 'application/xml' });
  }
  if (url === `${SITE}/favicon.svg`)
    return reply(200, '<svg/>', { 'content-type': 'image/svg+xml' });
  if (url === `${SITE}/og/home.png`) return reply(200, 'png', { 'content-type': 'image/png' });
  if (url === `${SITE}/favicon.ico`) return reply(200, 'ico', { 'content-type': 'image/x-icon' });
  if (url === `${SITE}/robots.txt`) {
    return reply(200, robotsTxt(dev), { 'content-type': 'text/plain; charset=utf-8' });
  }
  const wellKnown = wellKnownFiles(dev.appLinks).find((f) => url === `${SITE}/${f.key}`);
  if (wellKnown) {
    return reply(200, JSON.stringify(wellKnown.body), { 'content-type': 'application/json' });
  }
  return undefined;
};

/** The tile host: our TileJSON copy, and its root refusing to list the bucket. */
const tileHost: Route = (url, init, reply) => {
  if (url === TILE_JSON_URL) {
    const headers: Record<string, string> = { 'content-type': OPENFREEMAP_TILEJSON.contentType };
    if (init.headers?.origin) headers['access-control-allow-origin'] = '*';
    return reply(200, tileJson(), headers);
  }
  if (url === `${TILE_HOST}/`)
    return reply(403, ACCESS_DENIED, { 'content-type': 'application/xml' });
  return undefined;
};

/** Every other site URL is the 404 page. */
const notFound: Route = (url, _init, reply) =>
  url.startsWith(SITE) ? reply(404, NOT_FOUND, HTML) : undefined;

/** The club API refusing an anonymous caller, with CORS for the site only. */
const clubApi: Route = (url, init, reply) => {
  if (url !== `${cloudFor(dev).clubApiUrl}${API_PATHS.myClubs}`) return undefined;
  if (init.method === 'OPTIONS') {
    const origin = init.headers?.origin;
    return reply(
      200,
      '',
      origin === SITE
        ? {
            'access-control-allow-origin': SITE,
            'access-control-allow-headers': 'authorization',
          }
        : {},
    );
  }
  return reply(401, JSON.stringify({ error: { code: 'not_authenticated' } }));
};

/** The Stripe webhook and the site forms, refusing unsigned or empty posts. */
const posts: Route = (url, init, reply) => {
  if (url === cloudFor(dev).stripeWebhookUrl) return reply(400, '{}');
  if (url !== FORMS_WAITLIST) return undefined;
  if (init.method === 'OPTIONS') {
    const origin = init.headers?.origin;
    return reply(200, '', origin === SITE ? { 'access-control-allow-origin': SITE } : {});
  }
  return reply(400, JSON.stringify({ error: { code: 'invalid' } }));
};

const ROUTES_IN_ORDER = [sitePages, siteFiles, tileHost, notFound, clubApi, posts];

/** A healthy deployment as the checks expect it; `override` breaks one URL. */
export function fakeDev(override: Record<string, number> = {}): {
  fetch: SmokeFetch;
  calls: { url: string; method: string }[];
} {
  const calls: { url: string; method: string }[] = [];
  const fetch: SmokeFetch = async (url, init = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ url, method });
    const reply: Reply = (status, body = '', headers = {}) => ({
      status: override[url] ?? status,
      headers: { get: (n: string) => headers[n.toLowerCase()] ?? null },
      text: async () => body,
    });
    for (const route of ROUTES_IN_ORDER) {
      const answer = route(url, { ...init, method }, reply);
      if (answer) return answer;
    }
    throw new Error(`unexpected ${method} ${url}`);
  };
  return { fetch, calls };
}
