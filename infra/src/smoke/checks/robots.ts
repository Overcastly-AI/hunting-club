import { ROBOTS_FILE, robotsTxt } from '../../web-pages';
import { expect, type SmokeContext } from '../context';

export async function robots({ check, config, fetch, site }: SmokeContext) {
  await check(`/${ROBOTS_FILE} matches infra`, async () => {
    const res = await fetch(`${site}/${ROBOTS_FILE}`);
    expect(res.status === 200, `GET → ${res.status}`);
    expect(/^text\/plain/.test(res.headers.get('content-type') ?? ''), 'not text/plain');
    expect((await res.text()) === robotsTxt(config), 'content differs from infra');
    return config.searchIndexing ? 'GET → 200, allows crawling' : 'GET → 200, Disallow: /';
  });
}
