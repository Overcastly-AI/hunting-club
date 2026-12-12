// The route registry: the one list of public pages. Navigation, the footer, canonical
// URLs, Open Graph meta, the prerender list, sitemap.xml, robots.txt rules and the
// CloudFront allowlist and redirects (infra/src/web-pages.ts) all come from here. Add a
// page here and it is built, linked, served and tested.
import { themes } from '@huntclub/design';
import { APP_NAME, CLUB_PRICING, FREE_PARTY_MAX_MEMBERS, LEGAL_DOCS } from '@huntclub/shared';
import type { WaitlistRole } from '@huntclub/shared/siteForms';
import {
  ADMIN_PATH,
  BETA_ANCHOR,
  BETA_SIGNUP_PATH,
  CHECKOUT_RETURN_PATHS,
  DOWNLOAD_PATH,
  JOIN_BETA_LABEL,
  JOIN_PATH,
  SITE_PAGE_PATHS,
  SUPPORT_EMAIL,
  BUILD_WEB_ORIGIN,
  WEB_PAGE_PATHS,
} from '@huntclub/shared/app';

/** Where the site is served: the builds' environment's web origin (@huntclub/shared/app). */
export const SITE_ORIGIN = BUILD_WEB_ORIGIN;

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

/** Paths of the pages, for links (one list in @huntclub/shared). Each is registered in ROUTES below. */
export const PAGE_PATHS = SITE_PAGE_PATHS;

/**
 * A page's title: what the page is, then the site name ("Pricing: … | Overcastly"). Contact ends
 * with the support address instead (launch order S3).
 */
export const siteTitle = (page: string, end: string = APP_NAME) => `${page} | ${end}`;

const { year, month } = intervals;

export const ROUTES = [
  // Titles and descriptions word for word from the launch lead's order S3 (2026-12-11), with the
  // name Overcastly, the prices and the party size from their one source.
  {
    path: PAGE_PATHS.home,
    title: siteTitle('Hunting Club App, No Cell Service Needed'),
    description:
      'See your whole club or hunting party on one live map, with stand check-in, chat and overdue alerts over Meshtastic radios. Free for hunters. iPhone beta.',
  },
  {
    path: PAGE_PATHS.features,
    title: siteTitle('Offline Hunting App: Map, Check-In, Chat'),
    description:
      'A live party map, stand check-in, radio chat, overdue alerts and a harvest log that work with no cell service. See what is free and what clubs add.',
  },
  {
    path: PAGE_PATHS.clubs,
    title: siteTitle('Hunting Club App: Stand Sign-In Board'),
    description: `Replace the paper sign-in sheet. Who is in which stand, who is not back, the roster and guest passes, with no cell service. ${year.amount}/yr for the whole club.`,
  },
  {
    path: PAGE_PATHS.pricing,
    title: siteTitle(`Pricing: Free for Hunters, ${year.amount}/yr per Club`),
    description: `Hunters and parties of up to ${FREE_PARTY_MAX_MEMBERS} use ${APP_NAME} free. A club pays ${year.amount} a year or ${month.amount} a month, members pay nothing, with a ${trialDays}-day free trial.`,
  },
  {
    path: PAGE_PATHS.download,
    title: siteTitle('Join the iPhone Beta'),
    description: `${APP_NAME} is in beta on iPhone. Join the list to hear when testing opens and when it is in the App Store, and see which Meshtastic radio you need.`,
  },
  {
    path: PAGE_PATHS.faq,
    title: siteTitle('FAQ: Cell Service, Meshtastic Radios, Clubs'),
    description: `Do you need cell service? Which Meshtastic radio? How far does it reach? What does a club pay? Plain answers about ${APP_NAME}.`,
  },
  {
    path: PAGE_PATHS.contact,
    title: siteTitle(`Contact ${APP_NAME}`, SUPPORT_EMAIL),
    description: `Questions about the app, Meshtastic radios or club plans? Email ${SUPPORT_EMAIL} or send a message and we will reply by email.`,
  },
  {
    path: PAGE_PATHS.privacy,
    title: siteTitle(LEGAL_DOCS.privacy.title),
    description:
      'Free hunters have no account. Your location is shared only with your party or club while you are checked in, and there is no location history.',
  },
  {
    path: PAGE_PATHS.terms,
    title: siteTitle('Terms of Use'),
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

export const SIGN_IN: SiteLink = { label: 'Sign in', href: ADMIN_PATH };

/**
 * The beta list form on the download page, with "I am a" answered when `role` is given (the
 * forms script reads it from the query and focuses the email field).
 */
export const betaSignupPath = (role?: WaitlistRole) =>
  role
    ? `${DOWNLOAD_PATH}?${new URLSearchParams({ role }).toString()}#${BETA_ANCHOR}`
    : BETA_SIGNUP_PATH;

/**
 * The site's two calls to action (launch order S1), the one source of their words and where they
 * go; layout.tsx `Cta` draws them. The app is in beta, so the hunter's is the beta list. Club
 * billing is in Stripe test mode, so nobody can buy a club plan yet and "Start your free trial"
 * would be untrue: the club's is early access, the beta list with "Club admin or president"
 * chosen. It goes back to CLUB_PRICING.cta (to the admin) when live billing opens.
 */
export const CTAS = {
  beta: { label: JOIN_BETA_LABEL, href: betaSignupPath() },
  club: { label: 'Get club early access', href: betaSignupPath('club_admin') },
} as const satisfies Record<string, SiteLink>;

export type CtaKind = keyof typeof CTAS;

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

/** The pages' language for previews (og:locale), as `<html lang="en">` says for the page. */
export const OG_LOCALE = 'en_US';

/** A page's Open Graph image: `/` → /og/home.png, `/clubs` → /og/clubs.png. */
export const ogImagePath = (path: string) =>
  `/${OG_IMAGE.dir}/${path === '/' ? 'home' : path.slice(1).replace(/\//g, '-')}.png`;

/** The headline on a page's card: its title without its end (the site name, or Contact's address). */
export const ogHeadline = (title: string) => title.replace(/ \| [^|]*$/, '');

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

/** One Open Graph card: the page it is for, and its words (src/og.ts draws it). */
export interface OgCard {
  readonly path: string;
  readonly headline: string;
  readonly subline: string;
}

/**
 * Every Open Graph card the build renders (prerender.tsx): one per page, from its title and
 * description, and the one generic /join card. Social previews never see an invite's fragment, so
 * there is never a card per club or party, and no card ever carries a key.
 */
export const OG_CARDS: readonly OgCard[] = [
  ...ROUTES.map((r) => ({ path: r.path, headline: ogHeadline(r.title), subline: r.description })),
  { path: JOIN_PAGE.path, headline: JOIN_PAGE.ogHeadline, subline: JOIN_PAGE.description },
];
