import { API_PATHS } from '@huntclub/shared';
import { expect, type SmokeContext } from '../context';

export async function clubApiNeedsToken({ check, fetch }: SmokeContext, route: string) {
  await check(`club API ${API_PATHS.myClubs} needs a token`, async () => {
    const res = await fetch(route);
    const body = JSON.parse(await res.text()) as { error?: { code?: string } };
    expect(res.status === 401, `GET without a token → ${res.status}`);
    expect(body.error?.code === 'not_authenticated', `error code ${body.error?.code}`);
    return 'GET without a token → 401 not_authenticated';
  });
}
