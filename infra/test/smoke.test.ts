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
import { formatSmoke, runSmoke } from '../src/smoke';
import { SMOKE_REDIRECTS } from '../src/smoke/checks/redirects';
import { UNKNOWN_PAGE_PATH } from '../src/smoke/checks/unknownPage';
import type { SmokeFetch } from '../src/smoke/context';
import { SITE_FORMS_NOT_CONFIGURED } from '../src/smoke/endpoints';
import {
  contentSecurityPolicy,
  PERMISSIONS_POLICY,
  REFERRER_POLICY,
} from '../src/security-headers';
import { NOINDEX_HEADER, robotsTxt } from '../src/web-pages';
import { wellKnownFiles } from '../src/well-known';

const SITE = `https://${dev.domainName}`;
/** A site forms' Function URL (a fixed fake, so the test does not follow the real dev one). */
const FORMS = 'https://forms123.lambda-url.us-east-1.on.aws';
const CLOUD = { ...cloudFor(dev), siteFormsUrl: FORMS };
const FORMS_WAITLIST = `${FORMS}${SITE_FORM_PATHS.waitlist}`;
/** The head the site's Shell writes, then one H1. */
const HOME = [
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
const ADMIN = '<!doctype html><head><title>Club admin</title></head><div id="root"></div>';
const NOT_FOUND = [
  `<!doctype html><head><title>${NOT_FOUND_PAGE.title}</title></head><body><header>`,
  ...NAV_LINKS.map((l) => `<a href="${l.href}">${l.label}</a>`),
  `</header><main><a href="/">Home</a><a href="${ADMIN_PATH}">Sign in</a></main>`,
  '<footer></footer></body>',
].join('');
const ADMIN_PATHS = [ADMIN_PATH, ...WEB_PAGE_PATHS];
const HTML = { 'content-type': 'text/html' };
/** The security headers a healthy deployment sends (security-headers.ts). */
const SECURITY = {
  'content-security-policy': contentSecurityPolicy(dev, CLOUD),
  [PERMISSIONS_POLICY.header.toLowerCase()]: PERMISSIONS_POLICY.value,
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'strict-transport-security': 'max-age=31536000',
};
const PAGE = { ...HTML, ...SECURITY, 'referrer-policy': REFERRER_POLICY.site };
const JOIN_SCRIPT = '/assets/join-abc.js';
const TILE_HOST = `https://${tileHostName(dev.domainName)}`;
const TILE_JSON_URL = viaTileHost(OPENFREEMAP_TILEJSON.upstream, TILE_HOST);
/** OpenFreeMap's tile template for one weekly build. */
const UPSTREAM_TILES = `${OPENFREEMAP_TILEJSON.upstream}/20261122_1_pt/{z}/{x}/{y}.pbf`;
/** Our TileJSON copy as the mirror Lambda writes it: tiles on the tile host. */
const tileJson = (tile = viaTileHost(UPSTREAM_TILES, TILE_HOST)) =>
  JSON.stringify({ tilejson: '3.0.0', tiles: [tile] });

/** S3's answer to the tile host's root without s3:ListBucket. */
const ACCESS_DENIED = '<Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>';

/** A healthy deployment as the checks expect it; `override` breaks one URL. */
function fakeDev(override: Record<string, number> = {}): {
  fetch: SmokeFetch;
  calls: { url: string; method: string }[];
} {
  const cloud = cloudFor(dev);
  const calls: { url: string; method: string }[] = [];
  const fetch: SmokeFetch = async (url, init = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ url, method });
    const reply = (status: number, body = '', headers: Record<string, string> = {}) => ({
      status: override[url] ?? status,
      headers: { get: (n: string) => headers[n.toLowerCase()] ?? null },
      text: async () => body,
    });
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
    if (url === TILE_JSON_URL) {
      const headers: Record<string, string> = { 'content-type': OPENFREEMAP_TILEJSON.contentType };
      if (init.headers?.origin) headers['access-control-allow-origin'] = '*';
      return reply(200, tileJson(), headers);
    }
    if (url === `${TILE_HOST}/`)
      return reply(403, ACCESS_DENIED, { 'content-type': 'application/xml' });
    if (url.startsWith(SITE)) return reply(404, NOT_FOUND, HTML);
    if (url === `${cloud.clubApiUrl}${API_PATHS.myClubs}`) {
      if (method === 'OPTIONS') {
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
    }
    if (url === cloud.stripeWebhookUrl) return reply(400, '{}');
    if (url === FORMS_WAITLIST) {
      if (method === 'OPTIONS') {
        const origin = init.headers?.origin;
        return reply(200, '', origin === SITE ? { 'access-control-allow-origin': SITE } : {});
      }
      return reply(400, JSON.stringify({ error: { code: 'invalid' } }));
    }
    throw new Error(`unexpected ${method} ${url}`);
  };
  return { fetch, calls };
}

describe('dev smoke check', () => {
  it('passes against a healthy deployment, with read-only requests and one unsigned POST', async () => {
    const { fetch, calls } = fakeDev();
    const results = await runSmoke(dev, fetch, CLOUD);
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(calls.filter((c) => c.method === 'POST')).toEqual([
      { url: cloudFor(dev).stripeWebhookUrl, method: 'POST' },
      { url: FORMS_WAITLIST, method: 'POST' },
    ]);
    expect(calls.every((c) => ['GET', 'OPTIONS', 'POST'].includes(c.method))).toBe(true);
    expect(formatSmoke('dev', results)).toMatch(/all \d+ checks passed$/);
  });

  it('checks the site forms on dev: its Function URL is listed, so the run posts instead of noting', async () => {
    const real = cloudFor(dev);
    expect(real.siteFormsUrl).toMatch(/^https:\/\/[a-z0-9]+\.lambda-url\.us-east-1\.on\.aws$/);
    const { fetch } = fakeDev();
    const results = await runSmoke(dev, fetch, { ...real, siteFormsUrl: FORMS });
    expect(results.filter((r) => r.notConfigured)).toEqual([]);
    expect(results.map((r) => r.name)).toContain(
      `site forms ${SITE_FORM_PATHS.waitlist} refuses an empty body`,
    );
  });

  it('fails site forms that take an empty body, and notes (passing) when the URL is not configured yet', async () => {
    const { fetch } = fakeDev({ [FORMS_WAITLIST]: 200 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.detail)).toEqual(['empty POST → 200']);
    // Not deployed yet: a NOTE that passes, so Deploy dev stays green, and says what to do.
    const bare = { ...CLOUD, siteFormsUrl: undefined };
    const { fetch: healthy } = fakeDev();
    // A deployment without the URL sends the CSP without its origin.
    const withoutForms: SmokeFetch = async (url, init) => {
      const res = await healthy(url, init);
      const get = (n: string) =>
        n.toLowerCase() === 'content-security-policy' && res.headers.get(n)
          ? contentSecurityPolicy(dev, bare)
          : res.headers.get(n);
      return { ...res, headers: { get } };
    };
    const undeployed = await runSmoke(dev, withoutForms, bare);
    expect(undeployed.filter((r) => !r.ok)).toEqual([]);
    expect(undeployed.filter((r) => r.name.startsWith('site forms'))).toEqual([
      { name: 'site forms', ok: true, notConfigured: true, detail: SITE_FORMS_NOT_CONFIGURED },
    ]);
    const report = formatSmoke('dev', undeployed);
    expect(report).toContain(`NOTE  site forms: ${SITE_FORMS_NOT_CONFIGURED}`);
    expect(report).toMatch(/all \d+ checks passed, 1 not configured yet \(NOTE\)$/);
  });

  it('fails a webhook that errors instead of refusing, and says how many failed', async () => {
    const { fetch } = fakeDev({ [cloudFor(dev).stripeWebhookUrl!]: 502 });
    const results = await runSmoke(dev, fetch, CLOUD);
    expect(results.filter((r) => !r.ok).map((r) => r.detail)).toEqual(['unsigned POST → 502']);
    expect(formatSmoke('dev', results)).toMatch(/1 of \d+ checks failed$/);
  });

  it('fails an unknown path answered with 200 instead of the 404 page', async () => {
    const { fetch } = fakeDev({ [`${SITE}${UNKNOWN_PAGE_PATH}`]: 200 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.name)).toEqual([
      `unknown path ${UNKNOWN_PAGE_PATH} is the 404 page`,
    ]);
  });

  it('fails when a real admin path is not rewritten to the admin', async () => {
    const path = WEB_PAGE_PATHS[0];
    const { fetch } = fakeDev({ [`${SITE}${path}`]: 404 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.name)).toEqual([`page path ${path} serves the admin`]);
  });

  it('fails a redirect that serves the page instead', async () => {
    const { fetch } = fakeDev({ [`${SITE}/index.html`]: 200 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.detail)).toEqual(['GET /index.html → 200']);
  });

  it('fails dev without the noindex header, and checks every redirect', async () => {
    const { fetch } = fakeDev();
    const stripped: SmokeFetch = async (url, init) => {
      const res = await fetch(url, init);
      return url === `${SITE}/` ? { ...res, headers: { get: () => null } } : res;
    };
    const results = await runSmoke(dev, stripped, CLOUD);
    expect(results.filter((r) => !r.ok).map((r) => r.name)).toContain('site serves the home page');
    for (const from of Object.keys(SMOKE_REDIRECTS)) {
      expect(results.some((r) => r.name.startsWith(`${from} redirects`))).toBe(true);
    }
  });

  it('fails when the admin version file is missing', async () => {
    const { fetch } = fakeDev({ [`${SITE}${BUILD_VERSION_URL}`]: 404 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.name)).toEqual([`${BUILD_VERSION_URL} is served uncached`]);
  });

  it('fails a site page that is missing or is another page', async () => {
    const { fetch } = fakeDev();
    const wrong: SmokeFetch = async (url, init) =>
      url === `${SITE}/pricing` ? fetch(`${SITE}/`, init) : fetch(url, init);
    const failed = (await runSmoke(dev, wrong, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => [r.name, r.detail])).toEqual([
      ['site page /pricing is served', 'not this page (title differs)'],
    ]);
  });

  it('fails an invite page sent with a referrer', async () => {
    const { fetch } = fakeDev();
    const leaky: SmokeFetch = async (url, init) => {
      const res = await fetch(url, init);
      return url === `${SITE}${JOIN_PAGE.path}` ? { ...res, headers: { get: () => null } } : res;
    };
    const failed = (await runSmoke(dev, leaky, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.detail)).toEqual([
      'referrer-policy is missing',
      expect.stringMatching(/^wrong or missing: .*referrer-policy/),
    ]);
  });

  it('fails a home page with inline code the CSP would block', async () => {
    const { fetch } = fakeDev();
    const inline: SmokeFetch = async (url, init) => {
      const res = await fetch(url, init);
      if (url !== `${SITE}/`) return res;
      const body = HOME.replace('</head>', '<script>alert(1)</script></head>');
      return { ...res, text: async () => body };
    };
    const failed = (await runSmoke(dev, inline, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.detail)).toEqual(['CSP would block: inline script']);
  });

  it('fails a 404 page without the site nav', async () => {
    const { fetch } = fakeDev();
    const bare: SmokeFetch = async (url, init) => {
      const res = await fetch(url, init);
      if (url !== `${SITE}${UNKNOWN_PAGE_PATH}`) return res;
      return { ...res, text: async () => `<title>${NOT_FOUND_PAGE.title}</title>` };
    };
    const failed = (await runSmoke(dev, bare, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.name)).toEqual([
      `unknown path ${UNKNOWN_PAGE_PATH} is the 404 page`,
    ]);
  });

  it('fails a missing share card', async () => {
    const { fetch } = fakeDev({ [`${SITE}/og/home.png`]: 404 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.detail)).toEqual([`GET ${SITE}/og/home.png → 404`]);
  });

  it('fails a page without the CSP or with the wrong referrer policy', async () => {
    const { fetch } = fakeDev();
    const weak: SmokeFetch = async (url, init) => {
      const res = await fetch(url, init);
      if (url !== `${SITE}${ADMIN_PATH}`) return res;
      const get = (n: string) =>
        n === 'content-security-policy'
          ? null
          : n === 'referrer-policy'
            ? 'unsafe-url'
            : res.headers.get(n);
      return { ...res, headers: { get } };
    };
    const failed = (await runSmoke(dev, weak, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => [r.name, r.detail])).toEqual([
      [
        `${ADMIN_PATH} sends the security headers`,
        'wrong or missing: content-security-policy, referrer-policy',
      ],
    ]);
  });

  it('fails when the sitemap is missing', async () => {
    const { fetch } = fakeDev({ [`${SITE}/${SITEMAP_FILE}`]: 404 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.name)).toEqual([`/${SITEMAP_FILE} lists the site`]);
  });

  it('fails a missing file answered with 403 instead of 404', async () => {
    const { fetch } = fakeDev({ [`${SITE}/assets/smoke-missing.js`]: 403 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.detail)).toEqual(['GET /assets/smoke-missing.js → 403']);
  });

  it('fails when /favicon.ico is a raw 404 instead of the icon', async () => {
    const { fetch } = fakeDev({ [`${SITE}/favicon.ico`]: 404 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.name)).toEqual(['/favicon.ico is served']);
  });

  it('fails when robots.txt or the favicon is missing', async () => {
    const { fetch } = fakeDev({ [`${SITE}/robots.txt`]: 404, [`${SITE}/favicon.svg`]: 404 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.name).sort()).toEqual([
      '/robots.txt matches infra',
      'favicon is served',
    ]);
  });

  it('fails when the tile host has no TileJSON copy (the dev basemap without vectors)', async () => {
    const { fetch } = fakeDev({ [TILE_JSON_URL]: 404 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => [r.name, r.detail])).toEqual([
      [`tile host serves the vector TileJSON ${TILE_JSON_URL}`, 'GET → 404'],
    ]);
  });

  it("fails a TileJSON whose tiles are still on OpenFreeMap's host", async () => {
    const { fetch } = fakeDev();
    const unmirrored: SmokeFetch = async (url, init) => {
      const res = await fetch(url, init);
      return url === TILE_JSON_URL ? { ...res, text: async () => tileJson(UPSTREAM_TILES) } : res;
    };
    const failed = (await runSmoke(dev, unmirrored, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.detail)).toEqual([
      `tiles off the tile host's mirrors: ${UPSTREAM_TILES}`,
    ]);
  });

  it('fails a tile host root that lists the bucket (UAT 2026-12-11)', async () => {
    const { fetch } = fakeDev();
    const listing: SmokeFetch = async (url, init) => {
      const res = await fetch(url, init);
      return url === `${TILE_HOST}/`
        ? {
            ...res,
            status: 200,
            text: async () => '<ListBucketResult><Name>b</Name></ListBucketResult>',
          }
        : res;
    };
    const failed = (await runSmoke(dev, listing, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => [r.name, r.detail])).toEqual([
      [`tile host root ${TILE_HOST}/ does not list the bucket`, 'GET → 200'],
    ]);
  });
});
