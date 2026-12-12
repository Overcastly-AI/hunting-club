import { expect, FOREIGN_ORIGIN, type SmokeContext } from '../context';
import { preflight, type PreflightRequest } from '../preflight';

/** The site forms' preflight: a JSON POST from the site. */
const SITE_FORMS_PREFLIGHT: PreflightRequest = { method: 'POST', headers: 'content-type' };

export async function siteFormsCors({ check, fetch, site }: SmokeContext, waitlist: string) {
  await check('site forms CORS: the site origin only', async () => {
    const allowed = (await preflight(fetch, waitlist, site, SITE_FORMS_PREFLIGHT)).headers.get(
      'access-control-allow-origin',
    );
    expect(allowed === site, `site allow-origin is ${allowed ?? 'missing'}`);
    const foreign = (
      await preflight(fetch, waitlist, FOREIGN_ORIGIN, SITE_FORMS_PREFLIGHT)
    ).headers.get('access-control-allow-origin');
    expect(foreign !== FOREIGN_ORIGIN && foreign !== '*', `foreign allow-origin is ${foreign}`);
    return `allow-origin ${site}, not ${FOREIGN_ORIGIN}`;
  });
}
