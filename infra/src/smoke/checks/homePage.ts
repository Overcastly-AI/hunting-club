import { NOINDEX_HEADER } from '../../web-pages';
import { expect, type SmokeContext } from '../context';

export async function homePage({ check, config, fetch, pages, site }: SmokeContext) {
  await check('site serves the home page', async () => {
    const res = await fetch(`${site}/`);
    pages.home = await res.text();
    expect(res.status === 200, `GET / → ${res.status}`);
    expect(/text\/html/.test(res.headers.get('content-type') ?? ''), 'not text/html');
    expect((pages.home.match(/<h1[\s>]/g) ?? []).length === 1, 'not exactly one <h1>');
    const robots = res.headers.get(NOINDEX_HEADER.header);
    if (config.searchIndexing) expect(robots === null, `${NOINDEX_HEADER.header} is ${robots}`);
    else
      expect(robots === NOINDEX_HEADER.value, `${NOINDEX_HEADER.header} is ${robots ?? 'missing'}`);
    return `GET / → 200 text/html, ${NOINDEX_HEADER.header} ${robots ?? 'absent'}`;
  });
}
