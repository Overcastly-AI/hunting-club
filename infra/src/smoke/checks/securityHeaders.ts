// Security headers (security-headers.ts): the same CSP everywhere; /join sends no referrer.
import { ADMIN_PATH } from '@huntclub/shared';
import { JOIN_PAGE } from '@huntclub/site/routes';
import { contentSecurityPolicy, PERMISSIONS_POLICY, REFERRER_POLICY } from '../../security-headers';
import { expect, type SmokeContext } from '../context';

export async function securityHeaders({ check, cloud, config, fetch, site }: SmokeContext) {
  const expected = {
    'content-security-policy': contentSecurityPolicy(config, cloud),
    [PERMISSIONS_POLICY.header.toLowerCase()]: PERMISSIONS_POLICY.value,
    'x-frame-options': 'DENY',
    'x-content-type-options': 'nosniff',
  };
  for (const [path, referrer] of [
    ['/', REFERRER_POLICY.site],
    [ADMIN_PATH, REFERRER_POLICY.site],
    [JOIN_PAGE.path, REFERRER_POLICY.join],
  ] as const) {
    await check(`${path} sends the security headers`, async () => {
      const res = await fetch(`${site}${path}`);
      const wrong = Object.entries({ ...expected, 'referrer-policy': referrer })
        .filter(([name, value]) => res.headers.get(name) !== value)
        .map(([name]) => name);
      const hsts = res.headers.get('strict-transport-security') ?? '';
      if (!/max-age=\d+/.test(hsts)) wrong.push('strict-transport-security');
      expect(wrong.length === 0, `wrong or missing: ${wrong.join(', ')}`);
      return `CSP, Permissions-Policy, frame DENY, nosniff, HSTS, referrer ${referrer}`;
    });
  }
}
