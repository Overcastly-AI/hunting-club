import { ADMIN_PATH } from '@huntclub/shared';
import { expect, type SmokeContext } from '../context';

export async function adminPage({ check, fetch, pages, site }: SmokeContext) {
  await check(`admin is served at ${ADMIN_PATH}`, async () => {
    const res = await fetch(`${site}${ADMIN_PATH}`);
    pages.admin = await res.text();
    expect(res.status === 200, `GET ${ADMIN_PATH} → ${res.status}`);
    expect(pages.admin.includes('id="root"'), 'no app root element');
    return `GET ${ADMIN_PATH} → 200, app root`;
  });
}
