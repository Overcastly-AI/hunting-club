import { expect, type SmokeContext } from '../context';
import { CLUB_API_PREFLIGHT, preflight } from '../preflight';

export async function clubApiCorsSite({ check, fetch, site }: SmokeContext, route: string) {
  await check('CORS preflight from the web origin is allowed', async () => {
    const res = await preflight(fetch, route, site, CLUB_API_PREFLIGHT);
    const allowed = res.headers.get('access-control-allow-origin');
    expect(res.status < 300, `OPTIONS → ${res.status}`);
    expect(allowed === site, `allow-origin is ${allowed ?? 'missing'}`);
    const headers = (res.headers.get('access-control-allow-headers') ?? '').toLowerCase();
    expect(headers.includes('authorization'), 'authorization header not allowed');
    return `OPTIONS → ${res.status}, allow-origin ${site}`;
  });
}
