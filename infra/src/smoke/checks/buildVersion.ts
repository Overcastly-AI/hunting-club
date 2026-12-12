import { BUILD_VERSION_URL } from '@huntclub/shared';
import { expect, type SmokeContext } from '../context';

export async function buildVersion({ check, fetch, site }: SmokeContext) {
  await check(`${BUILD_VERSION_URL} is served uncached`, async () => {
    const res = await fetch(`${site}${BUILD_VERSION_URL}`);
    const cache = res.headers.get('cache-control') ?? '';
    const body = JSON.parse(await res.text()) as { buildId?: unknown };
    expect(res.status === 200, `GET → ${res.status}`);
    expect(typeof body.buildId === 'string', 'no buildId');
    expect(/no-cache|no-store/.test(cache), `cache-control is ${cache || 'missing'}`);
    return `GET → 200, cache-control ${cache}`;
  });
}
