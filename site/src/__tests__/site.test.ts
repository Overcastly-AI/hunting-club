// @vitest-environment jsdom
// (jsdom for DOMParser and axe: the pages are still rendered as static HTML strings.)
// The route registry, each page's document, the theme, the 404 page and the hosting data. The rest
// by feature: pageMarkup, pageClaims, header*, content*, clubs*, features, home*, headings, meta.
import { join } from 'node:path';
import { ADMIN_PATH, APP_NAME, VIEWPORT_META } from '@huntclub/shared/app';
import { filesMatching, sourceFiles, TOKEN_RULES } from '@huntclub/ui/testing/tokensOnly';
import { domOf, FORMS_SCRIPT, FORWARD_SCRIPT, MENU_SCRIPT, PAGE_VIEW_SCRIPT } from './fixtures';
import {
  canonicalUrl,
  HASH_FORWARD_SCRIPT,
  NOINDEX_PATHS,
  NOT_FOUND_PAGE,
  ogImagePath,
  outputFile,
  REDIRECTS,
  ROUTES,
  SITE_ORIGIN,
  sitemapXml,
  THEME_COLOR,
} from '../routes';
import { FOOTER_LINKS, NAV_LINKS, SIGN_IN } from '../links';
import { allPages, count, notFound, pages } from './pages';

describe('route registry', () => {
  it('has unique, well-formed paths', () => {
    const paths = ROUTES.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) expect(path).toMatch(/^\/([a-z0-9-]+(\/[a-z0-9-]+)*)?$/);
    expect(paths).toContain('/');
  });

  it.each(ROUTES)(
    '$path has a title of at most 60 and a description of 70 to 160 characters',
    (r) => {
      expect(r.title.length).toBeLessThanOrEqual(60);
      expect(r.description.length).toBeGreaterThanOrEqual(70);
      expect(r.description.length).toBeLessThanOrEqual(160);
    },
  );

  it('writes each page to <path>/index.html', () => {
    expect(outputFile('/')).toBe('index.html');
    expect(outputFile('/clubs')).toBe('clubs/index.html');
  });
});

describe.each(pages)('page $route.path', ({ route, html }) => {
  it('is a complete document with one H1, the canonical URL and Open Graph meta', () => {
    expect(html.startsWith('<!doctype html><html lang="en">')).toBe(true);
    expect(count(html, /<h1[\s>]/g)).toBe(1);
    expect(html).toContain(`<link rel="canonical" href="${canonicalUrl(route.path)}"/>`);
    expect(canonicalUrl(route.path).startsWith(SITE_ORIGIN)).toBe(true);
    expect(html).toContain(`<title>${route.title}</title>`);
    for (const property of ['og:title', 'og:description', 'og:url', 'og:type', 'og:site_name']) {
      expect(html).toContain(`property="${property}"`);
    }
  });

  it('ships no JavaScript but the header menu, the forms, the visit count and the home bookmark forward (no third-party analytics)', () => {
    const home = route.path === '/';
    const data = count(html, /<script type="application\/ld\+json">/g);
    const classic = html.match(/<script src="[^"]*"><\/script>/g) ?? [];
    const modules = html.match(/<script type="module" src="[^"]*"><\/script>/g) ?? [];
    expect(classic).toEqual(home ? [`<script src="${FORWARD_SCRIPT}"></script>`] : []);
    expect(modules).toEqual([
      `<script type="module" src="${MENU_SCRIPT}"></script>`,
      `<script type="module" src="${FORMS_SCRIPT}"></script>`,
      `<script type="module" src="${PAGE_VIEW_SCRIPT}"></script>`,
    ]);
    expect(count(html, /<script/gi)).toBe(classic.length + modules.length + data);
  });

  it("fits the iPhone's whole screen with the admin's own viewport, keeping clear of the notch", () => {
    expect(html).toContain(`<meta name="viewport" content="${VIEWPORT_META}"/>`);
    const body = domOf(html).body;
    for (const side of ['left', 'right', 'bottom']) {
      expect(body.className).toContain(`[env(safe-area-inset-${side})]`);
    }
  });

  it('colours the browser bar like the header, in each theme', () => {
    expect(html).toContain(
      `<meta name="theme-color" content="${THEME_COLOR.dark}" media="(prefers-color-scheme: dark)"/>`,
    );
    expect(html).toContain(
      `<meta name="theme-color" content="${THEME_COLOR.light}" media="(prefers-color-scheme: light)"/>`,
    );
  });

  it('shares a large card at its own absolute URL', () => {
    expect(html).toContain(
      `<meta property="og:image" content="${canonicalUrl(ogImagePath(route.path))}"/>`,
    );
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image"/>');
  });
});

describe('the theme and the kit', () => {
  const SRC = join(__dirname, '..');

  it.each(TOKEN_RULES)('no %s in the site sources (theme tokens only)', (_name, pattern) => {
    expect(filesMatching(SRC, sourceFiles(SRC, new Set(['img'])), pattern)).toEqual([]);
  });

  it('follows the device: dark by default, daylight from the kit theme when it prefers light', () => {
    for (const { html } of allPages) {
      expect(html).not.toMatch(/data-theme=|class="dark"|class="light"/);
    }
  });
});

describe('404 page', () => {
  const doc = domOf(notFound);

  it('has the shared header and footer, with the site nav', () => {
    const header = doc.querySelector('header')!;
    for (const link of [...NAV_LINKS, SIGN_IN]) {
      const a = header.querySelector(`a[href="${link.href}"]`);
      expect(a?.textContent).toBe(link.label);
    }
    expect(header.querySelector('[aria-current]')).toBeNull();
    expect(header.querySelector('a[href="/"]')?.textContent).toContain(APP_NAME);
    const footer = doc.querySelector('footer')!;
    for (const link of FOOTER_LINKS) {
      expect(footer.querySelector(`a[href="${link.href}"]`)).not.toBeNull();
    }
  });

  it('is noindex with no canonical URL, and offers a way home and to sign in', () => {
    expect(notFound).toContain('<meta name="robots" content="noindex"/>');
    expect(notFound).not.toContain('rel="canonical"');
    expect(notFound).toContain(`<title>${NOT_FOUND_PAGE.title}</title>`);
    const main = doc.querySelector('main')!;
    expect(main.querySelector('a[href="/"][data-variant="default"]')?.textContent).toBe(
      'Go to the home page',
    );
    expect(main.querySelector(`a[href="${ADMIN_PATH}"]`)).not.toBeNull();
    // Only the header menu's script, the footer form's and the visit count's (which counts
    // nothing here: a missing page is not a counted path).
    expect(notFound.match(/<script[^>]*>/g)).toEqual([
      `<script type="module" src="${MENU_SCRIPT}">`,
      `<script type="module" src="${FORMS_SCRIPT}">`,
      `<script type="module" src="${PAGE_VIEW_SCRIPT}">`,
    ]);
  });
});

describe('hosting data', () => {
  it('lists every registered page in sitemap.xml, and nothing that is noindex', () => {
    const xml = sitemapXml('2026-11-26');
    for (const route of ROUTES) {
      expect(xml).toContain(`<loc>${canonicalUrl(route.path)}</loc><lastmod>2026-11-26</lastmod>`);
    }
    for (const path of NOINDEX_PATHS) expect(xml).not.toContain(`${SITE_ORIGIN}${path}<`);
  });

  it('redirects only to registered pages or the admin, and never from one', () => {
    const paths = new Set<string>(ROUTES.map((r) => r.path));
    for (const [from, to] of Object.entries(REDIRECTS)) {
      expect(paths.has(from)).toBe(false);
      expect(paths.has(to) || to === SIGN_IN.href).toBe(true);
    }
  });

  it('forwards only #/ admin bookmarks to the admin', () => {
    const forward = (hash: string) => {
      let to: string | undefined;
      // eslint-disable-next-line @typescript-eslint/no-implied-eval -- runs the generated inline script, as the browser does
      new Function('location', HASH_FORWARD_SCRIPT)({ hash, replace: (u: string) => (to = u) });
      return to;
    };
    expect(forward('#/roster')).toBe(`${SIGN_IN.href}#/roster`);
    expect(forward('#features')).toBeUndefined();
    expect(forward('')).toBeUndefined();
  });
});
