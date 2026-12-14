// The dev smoke check against site pages: wrong pages, referrers, inline code, the 404 nav and headers.
import { ADMIN_PATH } from '@huntclub/shared';
import { JOIN_PAGE, NOT_FOUND_PAGE } from '@huntclub/site/routes';
import { dev } from '../config/dev';
import { runSmoke } from '../src/smoke';
import { UNKNOWN_PAGE_PATH } from '../src/smoke/checks/unknownPage';
import type { SmokeFetch } from '../src/smoke/context';
import { CLOUD, fakeDev, HOME, SITE } from './smokeDev';

describe('dev smoke check', () => {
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
});

describe('dev smoke check', () => {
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
});
