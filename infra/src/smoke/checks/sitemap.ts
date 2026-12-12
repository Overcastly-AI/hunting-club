import { canonicalUrl, SITEMAP_FILE } from '@huntclub/site/routes';
import { expect, type SmokeContext } from '../context';

export async function sitemap({ check, fetch, site }: SmokeContext) {
  await check(`/${SITEMAP_FILE} lists the site`, async () => {
    const res = await fetch(`${site}/${SITEMAP_FILE}`);
    const body = await res.text();
    expect(res.status === 200, `GET → ${res.status}`);
    expect(/xml/.test(res.headers.get('content-type') ?? ''), 'not XML');
    expect(body.includes(`<loc>${canonicalUrl('/')}</loc>`), 'no home page entry');
    return 'GET → 200 XML';
  });
}
