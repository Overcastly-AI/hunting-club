// The route registry: the one list of public pages. Navigation, the footer, canonical
// URLs, Open Graph meta, the prerender list, sitemap.xml, robots.txt rules and the
// CloudFront allowlist and redirects (infra/src/web-pages.ts) all come from here. Add a
// page here and it is built, linked, served and tested.
import { themes } from '@huntclub/design';
import { APP_NAME, CLUB_PRICING, FREE_PARTY_MAX_MEMBERS, LEGAL_DOCS } from '@huntclub/shared';
import {
  ADMIN_PATH,
  CHECKOUT_RETURN_PATHS,
  DOWNLOAD_PATH,
  GET_APP_LABEL,
  JOIN_PATH,
  LEGAL_PATHS,
  SUPPORT_EMAIL,
  WEB_DOMAINS,
  WEB_PAGE_PATHS,
} from '@huntclub/shared/app';

/** Where the site is served. Dev only so far; a production domain is added here. */
export const SITE_ORIGIN = `https://${WEB_DOMAINS.dev}`;

export interface SiteRoute {
  /** Absolute path, no trailing slash except the home page. */
  readonly path: string;
  /** `<title>`: at most 60 characters. */
  readonly title: string;
  /** Meta and Open Graph description: 70 to 160 characters. */
  readonly description: string;
}

const { intervals, trialDays } = CLUB_PRICING;
/** "$10/month or $100/year (save $20)", from the one pricing source. */
export const CLUB_PRICE_LINE = `${intervals.month.price} or ${intervals.year.price} (${intervals.year.savings})`;

/** Paths of the pages, for links. Each is registered in ROUTES below. */
export const PAGE_PATHS = {
  home: '/',
  features: '/features',
  clubs: '/clubs',
  pricing: '/pricing',
  download: DOWNLOAD_PATH,
  faq: '/faq',
  contact: '/contact',
  privacy: LEGAL_PATHS.privacy,
  terms: LEGAL_PATHS.terms,
} as const;

/** A page's title: what the page is, then the site name ("Contact | Overcastly"). */
export const siteTitle = (page: string) => `${page} | ${APP_NAME}`;

export const ROUTES = [
  {
    path: PAGE_PATHS.home,
    title: siteTitle('Hunting party map and chat, no cell service'),
    description: `A live map, chat and check-in for your hunting party over Meshtastic radios, with no cell service. Free for parties of up to ${FREE_PARTY_MAX_MEMBERS}; clubs subscribe.`,
  },
  {
    path: PAGE_PATHS.features,
    title: siteTitle('Features: map, check-in, chat, safety'),
    description:
      'A live offline map, check-in at a stand, a spot or on the move, radio chat, Ask for a Hand and overdue alerts. What is free and what clubs add.',
  },
  {
    path: PAGE_PATHS.clubs,
    title: siteTitle('Hunting club app: stands, roster, board'),
    description:
      'Run your hunting club or lease from one app: who is in which stand, who is overdue, the roster and a clubhouse board. Works with no cell service.',
  },
  {
    path: PAGE_PATHS.pricing,
    title: siteTitle('Pricing: free app, one plan for clubs'),
    description: `The app is free for hunters and parties of up to ${FREE_PARTY_MAX_MEMBERS}. Clubs pay ${CLUB_PRICE_LINE}, with a ${trialDays}-day free trial.`,
  },
  {
    path: PAGE_PATHS.download,
    title: siteTitle('Get the iPhone app'),
    description: `${APP_NAME} is being tested on iPhone before it goes into the App Store. See what you need: an iPhone and a Meshtastic radio with GPS.`,
  },
  {
    path: PAGE_PATHS.faq,
    title: siteTitle('FAQ: cell service, radios and clubs'),
    description: `Plain answers about ${APP_NAME}: cell service, which radio you need, what is free, what clubs pay for, your data and safety.`,
  },
  {
    path: PAGE_PATHS.contact,
    title: siteTitle('Contact'),
    description: `How to reach the ${APP_NAME} team with questions about the app, Meshtastic radios, or club plans and billing.`,
  },
  {
    path: PAGE_PATHS.privacy,
    title: siteTitle(LEGAL_DOCS.privacy.title),
    description: `What ${APP_NAME} does with your information: free hunters have no account, and your location is shared only while you are checked in.`,
  },
  {
    path: PAGE_PATHS.terms,
    title: siteTitle(LEGAL_DOCS.terms.title),
    description: `The terms for using ${APP_NAME}: not an emergency service, free for hunting parties, and what a club subscription covers.`,
  },
] as const satisfies readonly SiteRoute[];

export type SitePath = (typeof ROUTES)[number]['path'];

/**
 * The browser's toolbar colour (<meta name="theme-color">): the header bar's own colour, per
 * theme. The site follows the device's light or dark setting.
 */
export const THEME_COLOR = {
  dark: themes.dark.colors.canvas,
  light: themes.light.colors.canvas,
} as const;

/** Sections of the home page that other pages link to (ids on the page). */
export const HOME_SECTIONS = {
  pricing: 'pricing',
} as const;

export interface SiteLink {
  readonly label: string;
  readonly href: string;
}

/** The support email as a link (Contact, Download and the footer). */
export const SUPPORT_EMAIL_LINK: SiteLink = {
  label: SUPPORT_EMAIL,
  href: `mailto:${SUPPORT_EMAIL}`,
};

/** Header navigation, in order. */
export const NAV_LINKS: readonly SiteLink[] = [
  { label: 'Features', href: PAGE_PATHS.features },
  { label: 'For clubs', href: PAGE_PATHS.clubs },
  { label: 'Pricing', href: PAGE_PATHS.pricing },
  { label: 'FAQ', href: PAGE_PATHS.faq },
];

/** The header's main action. */
export const GET_THE_APP: SiteLink = { label: GET_APP_LABEL, href: PAGE_PATHS.download };

export const SIGN_IN: SiteLink = { label: 'Sign in', href: ADMIN_PATH };

/** A club admin's start: sign in to the club admin, then create the club. */
export const START_A_CLUB: SiteLink = { label: CLUB_PRICING.cta, href: ADMIN_PATH };

/** Footer link groups, each with a heading. */
export const FOOTER_GROUPS: readonly { heading: string; links: readonly SiteLink[] }[] = [
  {
    heading: 'Product',
    links: [
      { label: 'Features', href: PAGE_PATHS.features },
      { label: 'Pricing', href: PAGE_PATHS.pricing },
      { label: 'Download', href: PAGE_PATHS.download },
      { label: 'FAQ', href: PAGE_PATHS.faq },
    ],
  },
  {
    heading: 'Clubs',
    links: [{ label: 'For clubs', href: PAGE_PATHS.clubs }, SIGN_IN],
  },
  {
    heading: 'Company',
    links: [{ label: 'Contact', href: PAGE_PATHS.contact }, SUPPORT_EMAIL_LINK],
  },
  {
    heading: 'Legal',
    links: [
      { label: LEGAL_DOCS.privacy.title, href: PAGE_PATHS.privacy },
      { label: LEGAL_DOCS.terms.title, href: PAGE_PATHS.terms },
    ],
  },
];

/** Every footer link. */
export const FOOTER_LINKS: readonly SiteLink[] = FOOTER_GROUPS.flatMap((g) => g.links);

/** The canonical URL of a registered page. */
export const canonicalUrl = (path: string) => `${SITE_ORIGIN}${path}`;

/**
 * Open Graph images: one 1200×630 PNG per page, rendered at build time from the page's
 * title and description (src/og.ts), at a stable URL under og/ (cached for a day).
 */
export const OG_IMAGE = { dir: 'og', width: 1200, height: 630 } as const;

/** A page's Open Graph image: `/` → /og/home.png, `/clubs` → /og/clubs.png. */
export const ogImagePath = (path: string) =>
  `/${OG_IMAGE.dir}/${path === '/' ? 'home' : path.slice(1).replace(/\//g, '-')}.png`;

const SITE_NAME_SUFFIX = new RegExp(` \\| ${APP_NAME}$`);
/** The headline on a page's card: its title without the site name. */
export const ogHeadline = (title: string) => title.replace(SITE_NAME_SUFFIX, '');

/** The logo as a PNG (JSON-LD Organization logo), rendered from the mark at build time. */
export const SITE_LOGO = { file: 'logo.png', size: 512 } as const;

/**
 * The branded not-found page. CloudFront serves it for any missing path with a 404
 * status; it is never indexed and has no canonical URL.
 */
export const NOT_FOUND_PAGE = {
  file: '404.html',
  title: siteTitle('Page not found'),
  description: `This page does not exist. Go to the ${APP_NAME} home page, or sign in to the club admin.`,
} as const;

/**
 * Real paths the club admin (web/, under ADMIN_PATH) still answers: the Checkout return
 * pages. CloudFront sends them to the admin's index.html.
 */
export const ADMIN_PAGE_PATHS: readonly string[] = WEB_PAGE_PATHS;

/** Permanent redirects (301): old and guessable addresses. */
export const REDIRECTS: Readonly<Record<string, string>> = {
  '/index.html': '/',
  '/login': ADMIN_PATH,
  '/sign-in': ADMIN_PATH,
};

/** Never search results: the admin, invites and the Checkout return pages (robots.txt). */
export const NOINDEX_PATHS: readonly string[] = [
  ADMIN_PATH,
  JOIN_PATH,
  ...Object.values(CHECKOUT_RETURN_PATHS),
];

/** sitemap.xml: every registered page (all indexable), with the build date. */
export function sitemapXml(lastmod: string): string {
  const urls = ROUTES.map(
    (r) => `  <url><loc>${canonicalUrl(r.path)}</loc><lastmod>${lastmod}</lastmod></url>`,
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

export const SITEMAP_FILE = 'sitemap.xml';

/**
 * The home page's script: an old admin bookmark (/#/roster, from when the admin lived at
 * /) goes on to the admin (/app/#/roster). The prerender writes it to a content-hashed
 * file (never inline), so the CSP allows only this origin's scripts.
 */
export const HASH_FORWARD_SCRIPT = `if(location.hash.indexOf('#/')===0)location.replace('${ADMIN_PATH}'+location.hash)`;

/** Where a page is written in dist: `/` → index.html, `/clubs` → clubs/index.html. */
export const outputFile = (path: string) =>
  path === '/' ? 'index.html' : `${path.slice(1)}/index.html`;

/**
 * The invite landing page (/join): never indexed, no canonical URL, sent with no
 * referrer. The invite (with the radio channel key) is in the URL fragment, which never
 * reaches the server: the page's one self-hosted script reads it in the browser and
 * never sends or logs it. No third-party scripts, fonts or images.
 */
export const JOIN_PAGE = {
  path: JOIN_PATH,
  file: outputFile(JOIN_PATH),
  title: siteTitle('Your invite'),
  /** Social previews never see the fragment: one generic card, never per club or party. */
  ogHeadline: `You're invited to hunt with ${APP_NAME}`,
  description: `Open your ${APP_NAME} invite on your phone to join a hunting party or club. The app sets up your radio and works with no cell service.`,
} as const;
