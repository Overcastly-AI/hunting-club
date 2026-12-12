import { FAVICON_ICO } from '@huntclub/design';
import { expect, type SmokeContext } from '../context';

export async function faviconIco({ check, fetch, site }: SmokeContext) {
  await check(`/${FAVICON_ICO.file} is served`, async () => {
    const res = await fetch(`${site}/${FAVICON_ICO.file}`);
    expect(res.status === 200, `GET → ${res.status}`);
    expect(/^image\//.test(res.headers.get('content-type') ?? ''), 'not an image');
    return `GET → 200 ${res.headers.get('content-type')}`;
  });
}
