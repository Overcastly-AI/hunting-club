// @vitest-environment jsdom
// What the pages say, from the one source of each: prices, plans, the beta, the support email, the
// shared lines and lists.

import { ADMIN_PATH, SUPPORT_EMAIL } from '@huntclub/shared/app';

import { domOf } from './fixtures';

import { PAGE_PATHS, ROUTES } from '../routes';

import { SUPPORT_EMAIL_LINK } from '../links';

import { allPages, page, pages, textOf } from './pages';

/** Every href on a page, in its body (not the head's canonical and icons). */
const hrefs = (html: string) =>
  [...html.slice(html.indexOf('<body')).matchAll(/href="([^"]*)"/g)].map((m) => m[1]!);

describe('page content', () => {
  it('links within the site only to registered pages, sections, the admin or mail', () => {
    const allowed = new Set<string>([...ROUTES.map((r) => r.path), ADMIN_PATH]);
    for (const { html } of pages) {
      for (const href of hrefs(html)) {
        if (href.startsWith('mailto:')) continue;
        const [pathAndQuery = '', id] = href.split('#');
        const path = pathAndQuery.split('?')[0]!;
        if (id) {
          // An anchor: on this page, or on a registered page that has that id.
          if (path) expect(page(path)).toContain(`id="${id}"`);
          else expect(html).toContain(`id="${id}"`);
        } else expect(allowed.has(href)).toBe(true);
      }
    }
  });

  it('links the one support email on Contact, on Download and in every footer', () => {
    expect(SUPPORT_EMAIL_LINK).toEqual({
      label: 'hello@overcastly.com',
      href: 'mailto:hello@overcastly.com',
    });
    expect(SUPPORT_EMAIL_LINK.label).toBe(SUPPORT_EMAIL);
    const mailto = `a[href="${SUPPORT_EMAIL_LINK.href}"]`;
    for (const path of [PAGE_PATHS.contact, PAGE_PATHS.download]) {
      expect(domOf(page(path)).querySelector(`main ${mailto}`)?.textContent).toBe(SUPPORT_EMAIL);
    }
    for (const { html } of pages) {
      expect(domOf(html).querySelector(`footer ${mailto}`)?.textContent).toBe(SUPPORT_EMAIL);
    }
    // One address only, and the old placeholder words are gone.
    for (const { html } of allPages) {
      for (const m of html.matchAll(/mailto:([^"?]+)/g)) expect(m[1]).toBe(SUPPORT_EMAIL);
      expect(textOf(html)).not.toMatch(
        /support email address is coming soon|ask on the contact page/i,
      );
    }
  });
});
