import { ADMIN_PATH, WEB_PAGE_PATHS } from '@huntclub/shared';
import { expect, type SmokeContext } from '../context';

/** The real paths the admin still answers: each serves the admin's page. */
export async function adminPagePaths({ check, fetch, pages, site }: SmokeContext) {
  for (const path of WEB_PAGE_PATHS) {
    await check(`page path ${path} serves the admin`, async () => {
      const res = await fetch(`${site}${path}`);
      const body = await res.text();
      expect(res.status === 200, `GET ${path} → ${res.status}`);
      expect(pages.admin !== '' && body === pages.admin, `body differs from ${ADMIN_PATH}`);
      return `GET ${path} → 200, same page`;
    });
  }
}
