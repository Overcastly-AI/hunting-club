import { ROUTES } from '@huntclub/site/routes';
import { expect, type SmokeContext } from '../context';

/** Every site page but the home page (homePage checks that). */
export async function sitePages({ check, fetch, site }: SmokeContext) {
  for (const route of ROUTES.filter((r) => r.path !== '/')) {
    await check(`site page ${route.path} is served`, async () => {
      const res = await fetch(`${site}${route.path}`);
      const body = await res.text();
      expect(res.status === 200, `GET → ${res.status}`);
      expect(body.includes(`<title>${route.title}</title>`), 'not this page (title differs)');
      expect((body.match(/<h1[\s>]/g) ?? []).length === 1, 'not exactly one <h1>');
      return 'GET → 200, its title and one <h1>';
    });
  }
}
