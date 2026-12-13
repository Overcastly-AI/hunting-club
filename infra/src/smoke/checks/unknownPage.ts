import { ADMIN_PATH } from '@huntclub/shared';
import { NOT_FOUND_PAGE } from '@huntclub/site/routes';
import { NAV_LINKS } from '@huntclub/site/links';
import { expect, type SmokeContext } from '../context';

/** A path no page uses: CloudFront must answer with the 404 page and a 404 status. */
export const UNKNOWN_PAGE_PATH = '/smoke-unknown-page';

export async function unknownPage({ check, fetch, site }: SmokeContext) {
  await check(`unknown path ${UNKNOWN_PAGE_PATH} is the 404 page`, async () => {
    const res = await fetch(`${site}${UNKNOWN_PAGE_PATH}`);
    const body = await res.text();
    expect(res.status === 404, `GET → ${res.status}`);
    expect(body.includes(`<title>${NOT_FOUND_PAGE.title}</title>`), 'not the 404 page');
    // The shared header and footer, a way home and a way to the admin.
    const missing = [...NAV_LINKS.map((l) => l.href), '/', ADMIN_PATH].filter(
      (href) => !body.includes(`href="${href}"`),
    );
    expect(missing.length === 0, `no link to ${missing.join(', ')}`);
    expect(/<header[\s>]/.test(body) && /<footer[\s>]/.test(body), 'no site header or footer');
    return 'GET → 404, branded page with the site nav, home and admin links';
  });
}
