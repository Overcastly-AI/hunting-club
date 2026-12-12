import { expect, type SmokeContext } from '../context';

export async function favicon({ check, fetch, pages, site }: SmokeContext) {
  await check('favicon is served', async () => {
    const { icon } = pages;
    expect(icon !== '', 'no icon link in the page');
    const res = await fetch(`${site}${icon}`);
    expect(res.status === 200, `GET ${icon} → ${res.status}`);
    expect(/^image\//.test(res.headers.get('content-type') ?? ''), 'not an image');
    return `GET ${icon} → 200 ${res.headers.get('content-type')}`;
  });
}
