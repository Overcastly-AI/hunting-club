// App identity shared by the Expo app config, the web admin page and infra
// (universal-link files). The single source: never retype these elsewhere.

/** The product name, as people see it (app name, page titles, sign-in, site, store). */
export const APP_NAME = 'Overcastly';

/**
 * The name the product had until 2026-12-11 (owner decision: renamed to APP_NAME). Never shown:
 * job X01 (docs/JOBS.md) checks no screen, page, title or meta carries it. Identifiers that
 * stored data and installs depend on (APP_ID, URL_SCHEME, storage keys) keep their old values.
 */
export const FORMER_APP_NAME = 'Hunt Club Mesh';

/**
 * One line about the product, wherever it is described: the club admin's meta description
 * and sign-in, and the public site's app structured data.
 */
export const APP_DESCRIPTION =
  'Off-grid hunting for your party and club: a shared map, chat and check-in over small radios, with no cell service.';

/**
 * The viewport meta of every web page (the club admin and the public site). `viewport-fit=cover`
 * lets a page run under the iPhone's notch and home indicator, so the env(safe-area-inset-*)
 * padding each page sets is real; zoom stays allowed (only the club map takes pinches itself).
 */
export const VIEWPORT_META = 'width=device-width, initial-scale=1, viewport-fit=cover';

/** iOS bundle identifier and Android package name. */
export const APP_ID = 'com.overcastly.huntclub';

/**
 * Apple developer Team ID (public, not a secret): the AASA file infra publishes names the app as
 * `<team>.<APP_ID>`, so a join link opens the app on iPhone. app/eas.json's submit profile
 * carries it too (JSON cannot import it; an app test keeps the two equal).
 */
export const APPLE_TEAM_ID = 'VTSPGBF47F';

/** Custom URL scheme (`huntclub://…`), used by the in-app scanner and as a fallback. */
export const URL_SCHEME = 'huntclub';

/**
 * Web domain per environment: the admin page (S3 + CloudFront) and the host of the
 * https join links / universal links. Infra, mesh and web read it from here.
 */
export const WEB_DOMAINS = {
  dev: 'huntclub-dev.jaycobjones.com',
} as const;

/** A host's https origin, `https://<host>`: the one place an origin is built from a host name. */
export const httpsOrigin = (host: string) => `https://${host}`;

/** An environment's web origin, `https://<domain>`: the public site, the admin and the join links. */
export const webOrigin = (env: keyof typeof WEB_DOMAINS) => httpsOrigin(WEB_DOMAINS[env]);

/**
 * The environment the builds (app, web admin, public site) are for: dev until a production
 * environment exists. Change it here to point every build at another one; cloud.ts checks it is
 * also a CLOUD_ENVIRONMENTS entry.
 */
export const BUILD_ENVIRONMENT = 'dev' as const satisfies keyof typeof WEB_DOMAINS;

/** The build environment's web origin (BUILD_ENVIRONMENT): where the public site is served. */
export const BUILD_WEB_ORIGIN = webOrigin(BUILD_ENVIRONMENT);

/**
 * Where the club admin (the web app) is served: its Vite base and the public site's
 * "Sign in" link. Its pages are hash routes under it, e.g. /app/#/roster.
 */
export const ADMIN_PATH = '/app/';

/**
 * The club admin's pages, by hash path, with their names (its nav, and wherever the app points
 * an admin to one). The web's routes are built from these.
 */
export const ADMIN_PAGES = {
  club: 'My club',
  settings: 'Club settings',
  roster: 'Members',
  stands: 'Stands and zones',
  harvests: 'Harvests',
  maps: 'Map packs',
  billing: 'Billing',
  /** Operators only (the product owner): shown once the club API says the account is one. */
  operator: 'Operator',
} as const;
export type AdminPagePath = keyof typeof ADMIN_PAGES;

/** A club admin page's hash link: `#/roster`. */
export const adminPageHash = (path: AdminPagePath) => `#/${path}`;

/**
 * The admin link's query parameter naming where a Checkout was started from (checkoutSource.ts).
 * Here, not there: app.config.ts loads this file in plain Node, so it imports nothing.
 */
export const CHECKOUT_SOURCE_PARAM = 'src';

/**
 * The club admin on an environment's web domain, opened on `page` (else its home), for a link
 * from outside it (the app's Club tab). `source` tags a Checkout started from it (`?src=`,
 * checkoutSource.ts).
 */
export function adminUrl(
  env: keyof typeof WEB_DOMAINS,
  page?: AdminPagePath,
  source?: string,
): string {
  const query = source ? `?${CHECKOUT_SOURCE_PARAM}=${encodeURIComponent(source)}` : '';
  return `${webOrigin(env)}${ADMIN_PATH}${query}${page ? adminPageHash(page) : ''}`;
}

/**
 * The admin build's id file (web/build-version.ts writes it), served no-cache next to
 * its index.html so an open tab can tell a newer build is live.
 */
export const BUILD_VERSION_FILE = 'version.json';
export const BUILD_VERSION_URL = `${ADMIN_PATH}${BUILD_VERSION_FILE}`;

/** Privacy and Terms pages (copy in ./legal), linked from the web sign-in footer. */
export const LEGAL_PATHS = { privacy: '/privacy', terms: '/terms' } as const;

/**
 * Where the Privacy Policy and Terms are published (owner decision, 2026-12-12: the dev domain
 * stays live and linked until the owner approves overcastly.com). The one config value for their
 * absolute links (Stripe Checkout's agreement line); change it here to move them.
 * @alias BUILD_WEB_ORIGIN
 */
export const LEGAL_ORIGIN = BUILD_WEB_ORIGIN;

/** A legal document's absolute address: `https://<LEGAL_ORIGIN>/terms`. */
export const legalUrl = (doc: keyof typeof LEGAL_PATHS) => `${LEGAL_ORIGIN}${LEGAL_PATHS[doc]}`;

/**
 * The public site's page for getting the phone app (on the same domain as the admin), linked
 * from the admin wherever it sends someone to the app.
 */
export const DOWNLOAD_PATH = '/download';
/**
 * The public site's pages, by name: the one list of their paths. site/src/routes.ts registers each
 * (title, description, prerender), and the site's visit counts (./siteAnalytics) count only these
 * and /join.
 */
export const SITE_PAGE_PATHS = {
  home: '/',
  features: '/features',
  clubs: '/clubs',
  pricing: '/pricing',
  download: DOWNLOAD_PATH,
  radios: '/radios',
  faq: '/faq',
  about: '/about',
  contact: '/contact',
  privacy: LEGAL_PATHS.privacy,
  terms: LEGAL_PATHS.terms,
} as const;

/** The beta list form's anchor on DOWNLOAD_PATH: `/download#beta`. */
export const BETA_ANCHOR = 'beta';
/** Where every "Join the iPhone beta" link goes: the beta list form on DOWNLOAD_PATH. */
export const BETA_SIGNUP_PATH = `${DOWNLOAD_PATH}#${BETA_ANCHOR}`;
/**
 * The words of every link to the beta sign-up (the site's calls to action, web sign-in). Launch
 * order S1: the app is in beta, so nothing says "Get the free app". When the App Store listing
 * exists this becomes "Download on the App Store".
 */
export const JOIN_BETA_LABEL = 'Join the iPhone beta';

/** Path of the join page that club and party invite links open. */
export const JOIN_PATH = '/join';

/**
 * https paths the app claims as universal links (iOS) / app links (Android).
 * Club invite QR codes use `https://<web domain>/join…` so a camera scan works
 * even before the app is installed (docs/research/stripe-and-auth.md §9).
 */
export const APP_LINK_PATHS = [JOIN_PATH] as const;

/** Web admin pages Stripe Checkout returns to (on the web domain). */
export const CHECKOUT_RETURN_PATHS = {
  success: '/checkout/done',
  cancel: '/checkout/cancel',
} as const;

/**
 * Real (non-hash) paths the club admin (web/) answers on its own domain, with no sign-in:
 * the Checkout return pages. CloudFront serves the admin's index.html for each; the
 * admin's own pages use hash routes under ADMIN_PATH. /join, Privacy and Terms are static
 * pages of the public site.
 */
export const WEB_PAGE_PATHS = Object.values(CHECKOUT_RETURN_PATHS);

/**
 * Support email (owner decision, 2026-12-12): the site's Contact and Download pages and footer,
 * and the contact in the Privacy Policy and Terms.
 */
export const SUPPORT_EMAIL = 'hello@overcastly.com';

/**
 * Send feedback's email (the app's Club tab, About): to SUPPORT_EMAIL, its subject naming the app
 * and the build, its body a short template that ends with this version and build. The hunter's
 * own mail app sends it; nothing else (no location, no account) goes in it.
 */
export const FEEDBACK_EMAIL = {
  to: SUPPORT_EMAIL,
  subject: (build: string) => `${APP_NAME} feedback (build ${build})`,
  body: ({ version, build }: { version: string; build: string }) =>
    [
      'What happened?',
      '',
      '',
      'What did you expect to happen?',
      '',
      '',
      `${APP_NAME} ${version} (build ${build})`,
    ].join('\n'),
} as const;

/**
 * Who runs the app and site (compliance correction, 2026-12-12 01:39 UTC): the "we" of the
 * Privacy Policy and Terms.
 */
export const OPERATOR = 'Jaycob Jones, Pell City, Alabama';

/** The operator line at the top of both legal documents, word for word (01:39 UTC correction). */
export const OPERATOR_LINE = `${APP_NAME} is operated by ${OPERATOR} (contact: ${SUPPORT_EMAIL}).`;
