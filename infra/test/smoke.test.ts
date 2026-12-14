import { BUILD_VERSION_URL, WEB_PAGE_PATHS } from '@huntclub/shared';
import { SITE_FORM_PATHS } from '@huntclub/shared/siteForms';
import { dev } from '../config/dev';
import { cloudFor } from '../src/cloud';
import { formatSmoke, runSmoke } from '../src/smoke';
import { SMOKE_REDIRECTS } from '../src/smoke/checks/redirects';
import { UNKNOWN_PAGE_PATH } from '../src/smoke/checks/unknownPage';
import type { SmokeFetch } from '../src/smoke/context';
import { SITE_FORMS_NOT_CONFIGURED } from '../src/smoke/endpoints';
import { contentSecurityPolicy } from '../src/security-headers';
import { CLOUD, fakeDev, FORMS, FORMS_WAITLIST, SITE } from './smokeDev';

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
});

describe('dev smoke check', () => {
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
});
