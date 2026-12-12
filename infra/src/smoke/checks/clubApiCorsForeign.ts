import { expect, FOREIGN_ORIGIN, type SmokeContext } from '../context';
import { CLUB_API_PREFLIGHT, preflight } from '../preflight';

export async function clubApiCorsForeign({ check, fetch }: SmokeContext, route: string) {
  await check('CORS preflight from another origin is not allowed', async () => {
    const res = await preflight(fetch, route, FOREIGN_ORIGIN, CLUB_API_PREFLIGHT);
    const allowed = res.headers.get('access-control-allow-origin');
    expect(allowed !== FOREIGN_ORIGIN && allowed !== '*', `allow-origin is ${allowed}`);
    return `allow-origin ${allowed ?? 'absent'}`;
  });
}
