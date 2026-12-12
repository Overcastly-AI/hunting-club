import { ADMIN_PATH } from '@huntclub/shared';
import { REDIRECTS } from '@huntclub/site/routes';
import { expect, type SmokeContext } from '../context';
import { UNKNOWN_PAGE_PATH } from './unknownPage';

/** Redirects the CloudFront Function makes: the registry's, the bare admin root and a trailing slash. */
export const SMOKE_REDIRECTS: Record<string, string> = {
  ...REDIRECTS,
  [ADMIN_PATH.replace(/\/$/, '')]: ADMIN_PATH,
  [`${UNKNOWN_PAGE_PATH}/`]: UNKNOWN_PAGE_PATH,
};

export async function redirects({ check, fetch, site }: SmokeContext) {
  for (const [from, to] of Object.entries(SMOKE_REDIRECTS)) {
    await check(`${from} redirects to ${to}`, async () => {
      const res = await fetch(`${site}${from}`, { redirect: 'manual' });
      const location = res.headers.get('location');
      expect(res.status === 301, `GET ${from} → ${res.status}`);
      expect(location === to || location === `${site}${to}`, `location ${location ?? 'missing'}`);
      return `GET ${from} → 301 ${to}`;
    });
  }
}
