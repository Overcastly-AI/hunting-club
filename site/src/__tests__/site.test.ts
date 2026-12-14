// @vitest-environment jsdom
// (jsdom for DOMParser and axe: the pages are still rendered as static HTML strings.)
import { join } from 'node:path';
import {
  CLUB_BILLING,
  CLUB_LAPSE,
  CLUB_PRICING,
  CLUBS_PER_USER_MAX,
  FRESHNESS_THRESHOLDS_MS,
  LEGAL_DOCS,
  effectiveLine,
  REFUND_POLICY,
  MINUTE_MS,
  RADIO_IS_FREE,
  SAFETY_NOTE,
  whileClubBillingOpen,
} from '@huntclub/shared';
import {
  ADMIN_PATH,
  APP_NAME,
  BETA_ANCHOR,
  DOWNLOAD_PATH,
  JOIN_BETA_LABEL,
  SUPPORT_EMAIL,
  VIEWPORT_META,
} from '@huntclub/shared/app';
import { WAITLIST_ROLES } from '@huntclub/shared/siteForms';
import { CLOUD_ENVIRONMENTS } from '@huntclub/shared/cloud';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { filesMatching, sourceFiles, TOKEN_RULES } from '@huntclub/ui/testing/tokensOnly';
import { renderJoin, renderNotFound, renderPage } from '../render';
import { cspViolations } from '../csp';
import { FORM_ENDPOINT_ATTR, FORM_KIND_ATTR } from '../forms/forms';
import { SITE_FORMS_URL } from '../endpoints';
import { CLUB_FAQ, FAQ, FAQ_PREVIEW } from '../faq';
import { BEFORE_AFTER, ONE_PRICE_LINE } from '../pages/clubsCopy';
import { CONDITIONS, FEATURE_GROUPS, WHAT_YOU_NEED, WHAT_YOU_NEED_ROWS } from '../features';
import { HERO_AERIAL, SHOTS } from '../images';
import { BETA_POINTS, IPHONE_ONLY_LINE } from '../pages/Download';
import { JOIN_BETA_LINK } from '../pages/Join';
import { HERO_PROOF, STEPS, TILES } from '../pages/Home';
import { COMPARISON } from '../pages/Pricing';
import {
  BILLING_PERIOD_LABEL,
  CLUB_TICKS,
  clubPrice,
  FREE_TICKS,
  periodName,
  PERIODS,
  SHOWN_WHILE_CHECKED,
} from '../plans';
import {
  assets,
  CSS,
  domOf,
  FONT,
  FORMS_SCRIPT,
  FORWARD_SCRIPT,
  MENU_SCRIPT,
  PAGE_VIEW_SCRIPT,
} from './fixtures';
import {
  canonicalUrl,
  HASH_FORWARD_SCRIPT,
  HOME_SECTIONS,
  JOIN_PAGE,
  NOINDEX_PATHS,
  NOT_FOUND_PAGE,
  ogImagePath,
  outputFile,
  PAGE_PATHS,
  REDIRECTS,
  ROUTES,
  SITE_ORIGIN,
  sitemapXml,
  THEME_COLOR,
} from '../routes';
import { CTAS, FOOTER_LINKS, NAV_LINKS, SIGN_IN, SUPPORT_EMAIL_LINK } from '../links';
import { MESHTASTIC_ATTRIBUTION } from '../Footer';
import { MENU_MEDIA } from '../Header';
import { MENU_SHEET_ID, MENU_TOGGLE_ATTR } from '../menu/menu';
import { STRUCTURED_DATA } from '../structuredData';

const pages = ROUTES.map((r) => ({ route: r, html: renderPage(r.path, assets) }));
const notFound = renderNotFound(assets);
/** Every HTML file the site builds: the registered pages, 404.html and the /join page. */
const allPages = [
  ...pages.map((p) => ({ name: p.route.path, html: p.html })),
  { name: '404.html', html: notFound },
  { name: JOIN_PAGE.file, html: renderJoin(assets, '/assets/join-test.js') },
];
const page = (path: string) => pages.find((p) => p.route.path === path)!.html;
const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length;
/** Visible text only (no tags or inline data). */
const textOf = (html: string) =>
  html
    .replace(/<(style|script)[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
/** The text a visitor reads (no hidden states, no closed menu). */
const bodyText = (html: string) => {
  const doc = domOf(html);
  for (const el of doc.querySelectorAll('[hidden], dialog')) el.remove();
  return doc.body.textContent ?? '';
};
const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/);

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

describe.each(allPages)('$name', ({ html }) => {
  const doc = domOf(html);

  it('links the one stylesheet file and has no inline code the CSP would block', () => {
    expect(count(html, /<link rel="stylesheet"/g)).toBe(1);
    expect(html).toContain(`<link rel="stylesheet" href="${CSS}"/>`);
    expect(cspViolations(html)).toEqual([]);
  });

  it('gives every link and button outside a sentence the 48 px touch area', () => {
    // 48 tall always (`min-h-hit`), or the kit's `hit` utility: an invisible 48 x 48 area on a
    // coarse pointer (redesign spec 3). site/scripts/shoot.mjs measures it in a real browser.
    const small = [...doc.querySelectorAll('a, button, summary')].filter(
      (el) => !classesOf(el).some((c) => c === 'hit' || c === 'min-h-hit') && !el.closest('p, dd'),
    );
    expect(small.map((el) => el.outerHTML)).toEqual([]);
  });

  it('says "last known wind", never a live wind claim', () => {
    const text = textOf(html);
    expect(count(text, /\bwind\b/gi)).toBe(count(text, /\blast known wind\b/gi));
  });

  it('preloads the font and has a skip link to the main content', () => {
    expect(html).toContain(`<link rel="preload" as="font" type="font/woff2" href="${FONT}"`);
    const skip = doc.querySelector('body > a')!;
    expect(skip.getAttribute('href')).toBe('#main');
    expect(skip.textContent).toBe('Skip to content');
    expect(doc.querySelector('main#main')).not.toBeNull();
    expect(count(html, /<h1[\s>]/g)).toBe(1);
  });

  it('says 911 only in the safety note (footer, and Terms), and credits Meshtastic', () => {
    const footer = html.slice(html.indexOf('<footer'));
    const text = textOf(html);
    expect(count(text, /911/g)).toBe(text.split(SAFETY_NOTE).length - 1);
    expect(footer).toContain(SAFETY_NOTE);
    expect(footer).toContain(MESHTASTIC_ATTRIBUTION);
  });

  it('makes no claims the product cannot back', () => {
    const text = textOf(html);
    expect(text).not.toMatch(
      /shooting hours|first light|last light|night mode|SOS|★|stars?\b|rating|\breviews\b/i,
    );
    // No placeholder prices or unfinished copy, and no store badges before the listings.
    expect(text).not.toMatch(
      /\bTBD\b|\$TBD|App Store badge|Download on the App Store|Get it on Google Play/i,
    );
    expect(html).not.toMatch(/apps\.apple\.com|play\.google\.com|testflight\.apple\.com/);
    // No range numbers (distances): they depend on terrain and radio.
    expect(text).not.toMatch(/\d+(\.\d+)?\s?(mi|mile|miles|km|kilometers?)\b/i);
  });

  it('gives every picture its size, and words for any that is not decoration', () => {
    for (const img of doc.querySelectorAll('img')) {
      expect(img.getAttribute('width')).toMatch(/^\d+$/);
      expect(img.getAttribute('height')).toMatch(/^\d+$/);
      expect(img.hasAttribute('alt')).toBe(true);
    }
  });

  it('has no axe violations in its markup', async () => {
    document.documentElement.innerHTML = html.replace(/^<!doctype html><html[^>]*>|<\/html>$/g, '');
    expect(await axeViolations(document.body)).toEqual([]);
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

describe('header and links', () => {
  const home = domOf(page('/'));
  const header = home.querySelector('header')!;

  it('point only at registered pages, sections that exist, the admin or the support email', () => {
    const allowed = new Set<string>([
      ...ROUTES.map((r) => r.path),
      ADMIN_PATH,
      SUPPORT_EMAIL_LINK.href,
    ]);
    for (const link of [...NAV_LINKS, SIGN_IN, ...FOOTER_LINKS]) {
      expect(allowed.has(link.href)).toBe(true);
    }
  });

  it('send both calls to action to the beta list form, the club one with "Club admin or president" (S1)', () => {
    expect(CTAS.beta).toEqual({ label: JOIN_BETA_LABEL, href: `${DOWNLOAD_PATH}#${BETA_ANCHOR}` });
    expect(CTAS.beta.label).toBe('Join the iPhone beta');
    expect(CTAS.club.label).toBe('Get club early access');
    const club = new URL(CTAS.club.href, SITE_ORIGIN);
    expect([club.pathname, club.hash]).toEqual([DOWNLOAD_PATH, `#${BETA_ANCHOR}`]);
    expect(WAITLIST_ROLES[club.searchParams.get('role') as keyof typeof WAITLIST_ROLES]).toBe(
      'Club admin or president',
    );
    // The anchor is the email field of the download page's whole beta list form.
    const email = domOf(page(DOWNLOAD_PATH)).getElementById(BETA_ANCHOR)!;
    expect(email.getAttribute('name')).toBe('email');
    const form = email.closest('form[data-site-form="waitlist"]')!;
    expect(form.querySelector('input[name="role"]')).not.toBeNull();
  });

  it('say "Join the iPhone beta" and "Get club early access" on every page, never the old false ones', () => {
    for (const { name, html } of allPages) {
      const text = textOf(html);
      expect(text).not.toMatch(/Get the free app|Get the app\b/);
      // Club billing is in Stripe test mode: no page offers to start the trial (the admin's
      // Billing page does, once live billing opens).
      expect(text).not.toContain(CLUB_PRICING.cta);
      for (const a of domOf(html).querySelectorAll('a')) {
        // /join's own tells the beta list which kind of invite sent the visitor (B3: ?ref=invite).
        const beta =
          name === JOIN_PAGE.file && a.closest('main') ? JOIN_BETA_LINK.href : CTAS.beta.href;
        if (a.textContent === CTAS.beta.label) expect(a.getAttribute('href')).toBe(beta);
        if (a.textContent === CTAS.club.label) expect(a.getAttribute('href')).toBe(CTAS.club.href);
      }
    }
    const ctas = (path: string, cta: (typeof CTAS)[keyof typeof CTAS]) =>
      domOf(page(path)).querySelectorAll(`main a[href="${cta.href}"]`).length;
    for (const path of ['/', PAGE_PATHS.features, PAGE_PATHS.pricing]) {
      expect(ctas(path, CTAS.beta)).toBeGreaterThan(0);
    }
    for (const path of ['/', PAGE_PATHS.clubs, PAGE_PATHS.pricing]) {
      expect(ctas(path, CTAS.club)).toBeGreaterThan(0);
    }
  });

  it('show the nav, Sign in and the orange Join the iPhone beta in the header from the desktop width', () => {
    const nav = header.querySelector('nav[aria-label="Main"]')!;
    expect(classesOf(nav)).toEqual(expect.arrayContaining(['hidden', 'lg:flex']));
    for (const link of NAV_LINKS) {
      expect(nav.querySelector(`a[href="${link.href}"]`)?.textContent).toBe(link.label);
    }
    const signIn = header.querySelector(`a[href="${SIGN_IN.href}"]`)!;
    expect(signIn.getAttribute('data-variant')).toBe('ghost');
    const beta = header.querySelector(`a[href="${CTAS.beta.href}"]`)!;
    expect([beta.textContent, beta.getAttribute('data-variant')]).toEqual([
      CTAS.beta.label,
      'default',
    ]);
  });

  it('on a phone is the brand and one ghost menu button opening every link in a modal sheet', () => {
    const toggle = header.querySelector(`button[${MENU_TOGGLE_ATTR}]`)!;
    expect(toggle.getAttribute(MENU_TOGGLE_ATTR)).toBe(MENU_MEDIA);
    expect(toggle.getAttribute('data-variant')).toBe('ghost');
    expect(classesOf(toggle)).toContain('lg:hidden');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(MENU_SHEET_ID);
    // The sheet is the kit's <dialog>, closed until the script opens it, outside the header.
    const sheet = home.getElementById(MENU_SHEET_ID)!;
    expect(sheet.tagName).toBe('DIALOG');
    expect(sheet.hasAttribute('open')).toBe(false);
    expect(header.contains(sheet)).toBe(false);
    for (const link of [...NAV_LINKS, SIGN_IN, CTAS.beta]) {
      expect(sheet.querySelector(`a[href="${link.href}"]`)?.textContent).toBe(link.label);
    }
  });

  it('is one 56 px row, sticky, on the page colour at 85% with a blur and a hairline', () => {
    expect(classesOf(header)).toEqual(
      expect.arrayContaining(['sticky', 'top-0', 'h-14', 'border-b', 'bg-background/85']),
    );
  });

  it("marks the current page in the header's nav", () => {
    for (const link of NAV_LINKS) {
      const nav = domOf(page(link.href)).querySelector('nav[aria-label="Main"]')!;
      expect(nav.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe(link.href);
    }
    expect(header.querySelector('[aria-current]')).toBeNull();
  });
});

describe('page content', () => {
  /** Every href on a page, in its body (not the head's canonical and icons). */
  const hrefs = (html: string) =>
    [...html.slice(html.indexOf('<body')).matchAll(/href="([^"]*)"/g)].map((m) => m[1]!);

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

  it('shows the club price, trial and terms from CLUB_PRICING on Pricing and Clubs', () => {
    const pricing = textOf(page(PAGE_PATHS.pricing));
    for (const period of PERIODS) {
      const { amount, unit } = clubPrice(period);
      expect(pricing).toContain(`${amount} ${unit}`);
      expect(pricing).toContain(whileClubBillingOpen(CLUB_PRICING.intervals[period].trial));
    }
    expect(clubPrice('year')).toEqual({ amount: '$100', unit: 'per year, per club' });
    expect(pricing).toContain(CTAS.club.label);
    expect(pricing).toContain('$0');
    const clubs = textOf(page(PAGE_PATHS.clubs));
    expect(clubs).toContain(ONE_PRICE_LINE);
    expect(clubs).toContain(whileClubBillingOpen(CLUB_PRICING.terms));
    // The club's button is orange on Pricing and at the head of Clubs.
    for (const path of [PAGE_PATHS.pricing, PAGE_PATHS.clubs]) {
      const main = domOf(page(path)).querySelector('main')!;
      const starts = [...main.querySelectorAll(`a[href="${CTAS.club.href}"]`)];
      expect(starts.map((a) => a.textContent)).toContain(CTAS.club.label);
      expect(starts.some((a) => a.getAttribute('data-variant') === 'default')).toBe(true);
    }
    // On the home page's band (its orange is in the hero and header): the solid, never the
    // washed-out secondary. The price figure is 36 px in tabular figures (text-price).
    const home = domOf(page('/')).querySelector('main')!;
    const trial = [...home.querySelectorAll(`a[href="${CTAS.club.href}"]`)];
    expect(trial.length).toBeGreaterThan(0);
    for (const a of trial) expect(a.getAttribute('data-variant')).toBe('solid');
    const figures = [...home.querySelectorAll('p.text-price')];
    expect(figures.map((p) => p.firstChild?.textContent)).toContain(clubPrice('year').amount);
    for (const p of figures) expect(p.classList.contains('tabular-nums')).toBe(true);
  });

  it('draws the plans once and switches the club period with radios that need no script (S3)', () => {
    for (const [path, id] of [
      ['/', HOME_SECTIONS.pricing],
      [PAGE_PATHS.pricing, 'plans'],
    ] as const) {
      const doc = domOf(page(path));
      const section = doc.getElementById(id)!;
      expect(section.tagName).toBe('SECTION');
      // One Free card and one Club card in the HTML: no second copy for the other period.
      expect([...section.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([
        'Free',
        'Club',
      ]);
      expect(section.querySelectorAll(`a[href="${CTAS.club.href}"]`)).toHaveLength(1);
      // The period radios: one group, named, the default (Yearly, the owner's) checked.
      const group = section.querySelector('fieldset')!;
      expect(group.querySelector('legend')!.textContent).toBe(BILLING_PERIOD_LABEL);
      const radios = [...group.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
      expect(radios.map((r) => [r.name, r.value, r.checked])).toEqual(
        PERIODS.map((p) => [periodName(id), p, p === CLUB_PRICING.defaultInterval]),
      );
      expect(radios.map((r) => r.labels![0]!.textContent)).toEqual(
        PERIODS.map((p) => CLUB_PRICING.intervals[p].label),
      );
      // Each period's price shows only while its radio is checked.
      for (const period of PERIODS) {
        const price = [...section.querySelectorAll('p.text-price')].find(
          (p) => p.firstChild?.textContent === clubPrice(period).amount,
        )!;
        expect(price.parentElement!.className).toContain(SHOWN_WHILE_CHECKED[period]);
        expect(SHOWN_WHILE_CHECKED[period]).toContain(`[data-period=${period}]:checked`);
        expect(radios.find((r) => r.value === period)!.dataset.period).toBe(period);
      }
      expect(PERIODS[0]).toBe(CLUB_PRICING.defaultInterval);
    }
    // The home page's one orange button is the hero's: the plans' are outline and secondary.
    const home = domOf(page('/'));
    const plans = home.getElementById(HOME_SECTIONS.pricing)!;
    expect(plans.querySelector('[data-variant="default"]')).toBeNull();
    const text = textOf(plans.outerHTML);
    for (const tick of [...FREE_TICKS, ...CLUB_TICKS]) expect(text).toContain(tick);
  });

  it('compares the plans in one table, with a tick and a word for every yes', () => {
    const doc = domOf(page(PAGE_PATHS.pricing));
    const table = doc.querySelector('table')!;
    expect([...table.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual([
      'Feature',
      'Free',
      'Club',
    ]);
    const rows = COMPARISON.flatMap((g) => g.rows);
    const body = [...table.querySelectorAll('tbody tr')].filter((tr) => tr.querySelector('td'));
    expect(body).toHaveLength(rows.length);
    rows.forEach((row, i) => {
      const cells = [...body[i]!.querySelectorAll('td')];
      expect(body[i]!.querySelector('th')!.textContent).toBe(row.feature);
      [row.free, row.club].forEach((value, j) => {
        const cell = cells[j]!;
        const words: Record<string, string> = { yes: 'Yes', no: 'No' };
        expect(cell.textContent).toBe(words[value] ?? value);
        expect(cell.querySelector('.lucide-check') !== null).toBe(value === 'yes');
      });
    });
    expect([...table.querySelectorAll('th[scope="colgroup"]')].map((th) => th.textContent)).toEqual(
      COMPARISON.map((g) => g.group),
    );
    // Short words only: on a phone each plan column is 96 px.
    for (const row of rows) {
      for (const v of [row.free, row.club]) expect(v.length).toBeLessThanOrEqual(11);
    }
  });

  it('says plainly on Download what beta means and offers the beta list, with no store links', () => {
    const html = page(PAGE_PATHS.download);
    const download = textOf(html);
    expect(download).toContain('It is not in the App Store yet');
    expect(download).toContain('What beta means');
    for (const point of BETA_POINTS) expect(download).toContain(point);
    expect(download).not.toContain('Ask on the contact page');
    const dom = domOf(html);
    // The whole form in the page, so no short one in the footer.
    expect(dom.querySelectorAll('main form[data-site-form="waitlist"]')).toHaveLength(1);
    expect(dom.querySelector('footer form')).toBeNull();
    expect(dom.querySelector('main button[type="submit"]')!.getAttribute('data-variant')).toBe(
      'default',
    );
    expect(
      dom.querySelector('main a[href*="apps.apple.com"], main a[href*="play.google"]'),
    ).toBeNull();
    expect(download).toMatch(/Meshtastic radio with GPS/);
  });

  it('words the conditions line one way everywhere: "last known wind"', () => {
    expect(CONDITIONS).toMatch(/^Last known wind/);
    expect(textOf(page(PAGE_PATHS.pricing))).toContain(CONDITIONS);
  });

  it('shows Privacy and Terms from the shared copy, under their version line, not as drafts', () => {
    for (const [path, doc] of [
      [PAGE_PATHS.privacy, LEGAL_DOCS.privacy],
      [PAGE_PATHS.terms, LEGAL_DOCS.terms],
    ] as const) {
      const dom = domOf(page(path));
      expect(dom.querySelector('h1')!.textContent).toBe(doc.title);
      expect(textOf(page(path))).toContain(effectiveLine(doc));
      expect(textOf(page(path))).not.toMatch(/Draft, pending/);
      const headings = [...dom.querySelectorAll('main h2')].map((h) => h.textContent);
      for (const section of doc.sections) expect(headings).toContain(section.heading);
    }
  });

  it('answers Pricing\'s "Can I cancel?" with the refund terms and a Terms link (M4)', () => {
    const dom = domOf(page(PAGE_PATHS.pricing));
    const answer = [...dom.querySelectorAll('details')].find((d) =>
      d.querySelector('summary')!.textContent.startsWith('Can I cancel?'),
    )!;
    expect(answer.textContent).toContain(REFUND_POLICY);
    expect(answer.querySelector(`a[href="${PAGE_PATHS.terms}"]`)).not.toBeNull();
  });

  it('gives Contact a message form and the support email', () => {
    const contact = page(PAGE_PATHS.contact);
    expect(domOf(contact).querySelectorAll('main form[data-site-form="contact"]')).toHaveLength(1);
    expect(textOf(contact)).toMatch(/send us a message below/);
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

  it('says iPhone only: no Android on any page, in any title, meta or JSON-LD, and links the beta', () => {
    // Every built page whole: visible text, hidden states, head, meta, Open Graph and JSON-LD.
    for (const { name, html } of allPages) {
      expect(html.match(/android/i)?.[0], name).toBeUndefined();
    }
    for (const route of ROUTES) {
      expect(`${route.title} ${route.description}`).not.toMatch(/android/i);
    }
    expect(JSON.stringify(Object.values(STRUCTURED_DATA))).not.toMatch(/android/i);
    const download = domOf(page(PAGE_PATHS.download));
    const lede = [...download.querySelectorAll('main p')].find((p) =>
      p.textContent.startsWith(IPHONE_ONLY_LINE),
    )!;
    expect(lede.textContent).toBe(`${IPHONE_ONLY_LINE} ${CTAS.beta.label}.`);
    expect(IPHONE_ONLY_LINE).toBe(`${APP_NAME} is iPhone-only for now.`);
    expect(lede.querySelector('a')!.getAttribute('href')).toBe(CTAS.beta.href);
  });

  it('points every form at the dev site-forms Function URL', () => {
    expect(SITE_FORMS_URL).toBe(CLOUD_ENVIRONMENTS.dev.siteFormsUrl);
    expect(SITE_FORMS_URL).toMatch(/^https:\/\/[a-z0-9]+\.lambda-url\.us-east-1\.on\.aws$/);
    const forms = allPages.flatMap(({ html }) => [
      ...domOf(html).querySelectorAll(`form[${FORM_KIND_ATTR}]`),
    ]);
    expect(forms.length).toBeGreaterThan(0);
    for (const form of forms) expect(form.getAttribute(FORM_ENDPOINT_ATTR)).toBe(SITE_FORMS_URL);
  });

  it('promises no trial while club billing is not open: one "not open yet" line instead', () => {
    expect(CLUB_BILLING.open).toBe(false);
    const promises = [CLUB_PRICING.terms, ...PERIODS.map((p) => CLUB_PRICING.intervals[p].trial)];
    for (const { name, html } of allPages) {
      for (const promise of promises) expect(textOf(html), name).not.toContain(promise);
    }
    for (const path of ['/', PAGE_PATHS.clubs, PAGE_PATHS.pricing]) {
      expect(bodyText(page(path))).toContain(CLUB_BILLING.notOpen);
    }
    const tile = TILES.find((t) => t.shot === SHOTS.admin)!;
    expect(tile.text).toBe(
      `Properties, zones, stands, the roster and invites. ${CLUB_BILLING.notOpen}`,
    );
  });

  it('says what a lapse keeps and freezes in the one shared words, on Clubs and Pricing', () => {
    for (const path of [PAGE_PATHS.clubs, PAGE_PATHS.pricing]) {
      expect(bodyText(page(path))).toContain(CLUB_LAPSE);
    }
  });

  it('says everything over the radio is free in the one shared line', () => {
    for (const path of [PAGE_PATHS.features, PAGE_PATHS.pricing, PAGE_PATHS.faq]) {
      expect(bodyText(page(path))).toContain(RADIO_IS_FREE);
    }
  });

  it('lists what you need from the one list on Download and Pricing, and the FAQ says the same', () => {
    for (const path of [PAGE_PATHS.download, PAGE_PATHS.pricing]) {
      const main = domOf(page(path)).querySelector('main')!;
      const section = [...main.querySelectorAll('h2')].find(
        (h) => h.textContent === 'What you need',
      )!.parentElement!.parentElement!;
      const rows = [...section.querySelectorAll('li')].map((li) => [
        li.querySelector('h3')!.textContent,
        li.querySelector('p')!.textContent,
      ]);
      expect(rows, path).toEqual(WHAT_YOU_NEED_ROWS.map((r) => [r.title, r.text]));
    }
    const radioAnswers = FAQ.filter((i) => i.a.includes(WHAT_YOU_NEED.radio.text));
    expect(radioAnswers.map((i) => i.q)).toEqual(['Do I need a radio?']);
    expect(textOf(page(PAGE_PATHS.pricing))).toContain(`No. ${WHAT_YOU_NEED.radio.text}`);
  });
});

describe('clubs page (launch order S4)', () => {
  const doc = domOf(page(PAGE_PATHS.clubs));
  const main = doc.querySelector('main')!;
  /** The words a visitor reads in main, the forms' fields and choices left out. */
  const words = () => {
    const copy = main.cloneNode(true) as HTMLElement;
    for (const el of copy.querySelectorAll('form, [hidden]')) el.remove();
    return (copy.textContent ?? '').split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w));
  };

  it('says the price plainly, word for word, from the one pricing source', () => {
    expect(ONE_PRICE_LINE).toBe(
      `One price for the whole club: ${CLUB_PRICING.intervals.year.amount} a year. Members pay nothing.`,
    );
    expect(ONE_PRICE_LINE).toBe('One price for the whole club: $100 a year. Members pay nothing.');
    expect([...main.querySelectorAll('h2')].map((h) => h.textContent)).toContain(ONE_PRICE_LINE);
    expect(bodyText(page(PAGE_PATHS.clubs))).toContain(CLUB_PRICING.intervals.month.price);
  });

  it('names no competitor and compares no prices (that is for the /compare pages)', () => {
    expect(textOf(page(PAGE_PATHS.clubs))).not.toMatch(
      /cohunt|huntingclub\.app|hunt club app|onx|huntstand|spartan|basemap|garmin|\$24\.99|\$99/i,
    );
  });

  it('shows the before and after, word for word', () => {
    const items = [...main.querySelectorAll('dl > div')].map((d) => [
      d.querySelector('dt')!.textContent,
      d.querySelector('dd')!.textContent,
    ]);
    expect(items).toEqual(BEFORE_AFTER.map((b) => [b.label, b.text]));
    expect(
      BEFORE_AFTER.map((b) => `${b.label}: ${b.text[0]!.toLowerCase()}${b.text.slice(1)}`),
    ).toEqual([
      'Before: a paper sheet at the gate, a group text, and a headcount at dark.',
      'After: the board shows who is in which stand and who is overdue, even with no bars.',
    ]);
  });

  it('shows four or more real captures, each with its own description', () => {
    const pictures = [...main.querySelectorAll('img')];
    expect(pictures.length).toBeGreaterThanOrEqual(4);
    const known = new Map(Object.values(SHOTS).map((s) => [s.dark, s.alt]));
    for (const img of pictures) expect(known.get(img.getAttribute('src')!)).toBe(img.alt);
    const alts = pictures.map((img) => img.alt);
    expect(new Set(alts).size).toBe(alts.length);
    for (const alt of alts) expect(alt.split(' ').length).toBeGreaterThanOrEqual(12);
    // The board, the stands, the roster and a harvest.
    for (const shot of [
      SHOTS.featureBoard,
      SHOTS.featureCheckIn,
      SHOTS.featureRoster,
      SHOTS.featureHarvests,
    ]) {
      expect(pictures.map((img) => img.getAttribute('src'))).toContain(shot.dark);
    }
    // The board loads first; the rest lazily.
    expect(pictures[0]!.getAttribute('src')).toBe(SHOTS.featureBoard.dark);
    expect(pictures[0]!.getAttribute('loading')).toBe('eager');
  });

  it('has the club form halfway down and again at the bottom', () => {
    const bands = [...main.children];
    const withForm = bands
      .map((band, i) => (band.querySelector('form[data-site-form="waitlist"]') ? i : -1))
      .filter((i) => i >= 0);
    expect(withForm).toHaveLength(2);
    const [middle, bottom] = withForm as [number, number];
    expect(middle / (bands.length - 1)).toBeGreaterThanOrEqual(0.25);
    expect(middle / (bands.length - 1)).toBeLessThanOrEqual(0.6);
    expect(bottom).toBe(bands.length - 1);
  });

  it('has 900 or more words of real copy', () => {
    expect(words().length).toBeGreaterThanOrEqual(900);
  });

  it('answers club questions from the one FAQ list', () => {
    for (const item of CLUB_FAQ) expect(FAQ).toContain(item);
    const text = bodyText(page(PAGE_PATHS.clubs));
    for (const item of CLUB_FAQ) expect(text).toContain(item.q);
    expect(text).toContain(`up to ${CLUBS_PER_USER_MAX} clubs`);
  });
});

describe('features and FAQ', () => {
  it('gives every feature group an anchor, words for Free and Club, and a real capture or none', () => {
    const features = domOf(page(PAGE_PATHS.features));
    const ids = FEATURE_GROUPS.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const group of FEATURE_GROUPS) {
      expect(group.free ?? group.club).toBeTruthy();
      const band = features.getElementById(group.id)!;
      const terms = [...band.querySelectorAll('dt')].map((dt) => dt.textContent);
      expect(terms).toEqual([
        ...(group.free ? ['Free'] : []),
        ...(group.club ? [group.free ? 'Club adds' : 'Club'] : []),
      ]);
      if (!group.shot) {
        expect(band.querySelector('img, [role="img"]')).toBeNull();
      } else {
        const img = band.querySelector('img')!;
        expect([img.getAttribute('src'), img.getAttribute('alt')]).toEqual([
          group.shot.dark,
          group.shot.alt,
        ]);
        expect(band.querySelector('source')!.getAttribute('srcset')).toBe(group.shot.daylight);
      }
    }
  });

  it('makes each /faq question a heading over its answer, never a heading inside a dt', () => {
    const main = domOf(page(PAGE_PATHS.faq)).querySelector('main')!;
    expect(main.querySelectorAll('dl, dt, dd')).toHaveLength(0);
    const items = [...main.querySelectorAll('section > h2')].map((h) => [
      h.textContent,
      h.nextElementSibling!.textContent,
    ]);
    expect(items).toEqual(FAQ.map((i) => [i.q, i.a]));
  });

  it('answers every question on /faq, the emergency one with the safety note word for word', () => {
    const faq = textOf(page(PAGE_PATHS.faq));
    for (const item of FAQ) {
      expect(faq).toContain(item.q);
      expect(faq).toContain(item.a);
    }
    expect(FAQ.find((i) => /emergency/.test(i.q))?.a).toContain(SAFETY_NOTE);
    const home = domOf(page('/'));
    const summaries = [...home.querySelectorAll('details > summary')].map((s) => s.textContent);
    expect(summaries).toEqual(FAQ_PREVIEW.map((item) => item.q));
    expect(home.querySelector(`main a[href="${PAGE_PATHS.faq}"]`)).not.toBeNull();
  });
});

describe('home page', () => {
  const html = page('/');
  const doc = domOf(html);
  const hero = doc.querySelector('main > section')!;

  it('opens on the hero: the pitch over the USGS aerial, its buttons and the three facts', () => {
    expect(hero.querySelector('h1')!.textContent).toBe(
      'See where everyone is hunting, with no cell service',
    );
    const aerial = hero.querySelector(`img[src="${HERO_AERIAL.webp}"]`)!;
    expect(aerial.getAttribute('alt')).toBe('');
    expect(hero.querySelector(`source[type="image/avif"]`)!.getAttribute('srcset')).toBe(
      HERO_AERIAL.avif,
    );
    const buttons = [...hero.querySelectorAll('a')];
    expect(buttons.map((a) => [a.textContent, a.getAttribute('data-variant')])).toEqual([
      [CTAS.beta.label, 'default'],
      ['Set up your club', 'outline'],
    ]);
    expect([...hero.querySelectorAll('li')].map((li) => li.textContent)).toEqual(
      HERO_PROOF.map((p) => p.text),
    );
    // The page's only orange button outside the header.
    const main = doc.querySelector('main')!;
    expect(main.querySelectorAll('[data-variant="default"]')).toHaveLength(1);
  });

  it("frames the real app's map at peek in a phone, loaded first, in the device's theme", () => {
    const img = hero.querySelector(`img[src="${SHOTS.heroApp.dark}"]`)!;
    expect(img.getAttribute('alt')).toBe(SHOTS.heroApp.alt);
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('fetchpriority')).toBe('high');
    const source = img.parentElement!.querySelector('source')!;
    expect(source.getAttribute('media')).toBe('(prefers-color-scheme: light)');
    expect(source.getAttribute('srcset')).toBe(SHOTS.heroApp.daylight);
    // Everything else waits until it is scrolled to.
    const lazy = [...doc.querySelectorAll('img')].filter((i) => !hero.contains(i));
    expect(lazy.every((i) => i.getAttribute('loading') === 'lazy')).toBe(true);
  });

  it('shows the product in four real captures (spans 4 + 2, then 2 + 4), each with one sentence', () => {
    const tiles = [...doc.querySelectorAll('[data-slot="card"]')].filter((c) =>
      c.querySelector('img'),
    );
    expect(tiles).toHaveLength(TILES.length);
    expect(TILES.map((t) => (t.wide ? 4 : 2))).toEqual([4, 2, 2, 4]);
    tiles.forEach((tile, i) => {
      expect(tile.querySelector('h3')!.textContent).toBe(TILES[i]!.title);
      expect(classesOf(tile)).toContain(TILES[i]!.wide ? 'lg:col-span-4' : 'lg:col-span-2');
    });
    expect(TILES[0]!.text).toContain(`${FRESHNESS_THRESHOLDS_MS.fresh / MINUTE_MS} minutes`);
  });

  it('numbers the three setup steps, a real sequence', () => {
    const steps = [...doc.querySelectorAll('main ol > li')];
    expect(steps.map((li) => li.querySelector('h3')!.textContent)).toEqual(
      STEPS.map((s) => s.title),
    );
  });

  it('says sunrise and sunset only: no legal or derived shooting times', () => {
    expect(bodyText(html)).not.toMatch(/first light|last light|legal hunting|shooting/i);
  });
});

describe('headings and meta (launch order S3)', () => {
  it('gives every page the exact title and description the launch lead set', () => {
    // Word for word from order S3 (2026-12-11), with the name Overcastly (2026-12-11 rename).
    const meta = Object.fromEntries(ROUTES.map((r) => [r.path, [r.title, r.description]]));
    expect(meta).toEqual({
      '/': [
        'Hunting Club App, No Cell Service Needed | Overcastly',
        'See your whole club or hunting party on one live map, with stand check-in, chat and overdue alerts over Meshtastic radios. Free for hunters. iPhone beta.',
      ],
      '/clubs': [
        'Hunting Club App: Stand Sign-In Board | Overcastly',
        'Replace the paper sign-in sheet. Who is in which stand, who is not back, the roster and guest passes, with no cell service. $100/yr for the whole club.',
      ],
      '/features': [
        'Offline Hunting App: Map, Check-In, Chat | Overcastly',
        'A live party map, stand check-in, radio chat, overdue alerts and a harvest log that work with no cell service. See what is free and what clubs add.',
      ],
      '/pricing': [
        'Pricing: Free for Hunters, $100/yr per Club | Overcastly',
        'Hunters and parties of up to 3 use Overcastly free. A club pays $100 a year or $10 a month, members pay nothing, with a 14-day free trial.',
      ],
      '/download': [
        'Join the iPhone Beta | Overcastly',
        'Overcastly is in beta on iPhone. Join the list to hear when testing opens and when it is in the App Store, and see which Meshtastic radio you need.',
      ],
      '/faq': [
        'FAQ: Cell Service, Meshtastic Radios, Clubs | Overcastly',
        'Do you need cell service? Which Meshtastic radio? How far does it reach? What does a club pay? Plain answers about Overcastly.',
      ],
      '/contact': [
        'Contact Overcastly | hello@overcastly.com',
        'Questions about the app, Meshtastic radios or club plans? Email hello@overcastly.com or send a message and we will reply by email.',
      ],
      '/privacy': [
        'Privacy Policy | Overcastly',
        'Free hunters have no account. Your location is shared only with your party or club while you are checked in, and there is no location history.',
      ],
      '/terms': [
        'Terms of Use | Overcastly',
        'The terms for using Overcastly: not an emergency service, free for hunting parties, and what a club subscription covers.',
      ],
    });
    for (const [title, description] of Object.values(meta)) {
      expect(title!.length).toBeLessThanOrEqual(60);
      expect(description!.length).toBeLessThanOrEqual(155);
    }
  });

  it('gives Features, FAQ and Download their new H1s', () => {
    const h1 = (path: string) => domOf(page(path)).querySelector('h1')!.textContent;
    expect(h1(PAGE_PATHS.features)).toBe('Offline hunting app features');
    expect(h1(PAGE_PATHS.faq)).toBe(`${APP_NAME} FAQ: cell service, radios and clubs`);
    expect(h1(PAGE_PATHS.download)).toBe(`Join the ${APP_NAME} iPhone beta`);
  });

  it.each(allPages)(
    '$name: the H1 is the first heading, and the footer columns are not headings',
    ({ html }) => {
      const doc = domOf(html);
      expect(doc.querySelector('h1, h2, h3, h4, h5, h6')!.tagName).toBe('H1');
      expect(doc.querySelectorAll('footer nav :is(h1, h2, h3, h4, h5, h6)')).toHaveLength(0);
      // The menu sheet keeps its name (the dialog's label) without being a heading.
      const sheet = doc.getElementById(MENU_SHEET_ID)!;
      const name = doc.getElementById(sheet.getAttribute('aria-labelledby')!);
      expect([name?.tagName, name?.textContent]).toEqual(['P', 'Menu']);
    },
  );

  it('never repeats a heading on a page (one pricing render)', () => {
    for (const { name, html } of allPages) {
      const headings = [...domOf(html).querySelectorAll('h1, h2, h3')].map((h) => h.textContent);
      expect(
        headings.filter((h, i) => headings.indexOf(h) !== i),
        name,
      ).toEqual([]);
    }
  });
});
