// The site's links: header navigation, the footer, the support address and the two calls to
// action. Every href comes from the route registry (routes.ts) or @huntclub/shared/app.
import { CLUB_BILLING, CLUB_PRICING, LEGAL_DOCS } from '@huntclub/shared';
import type { WaitlistRole } from '@huntclub/shared/siteForms';
import {
  ADMIN_PATH,
  BETA_ANCHOR,
  BETA_SIGNUP_PATH,
  DOWNLOAD_PATH,
  JOIN_BETA_LABEL,
  SUPPORT_EMAIL,
} from '@huntclub/shared/app';
import { PAGE_PATHS } from './routes';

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

/** The radio buying guide (launch order S5): the home page's "Which radio?" and the footer. */
export const RADIO_GUIDE: SiteLink = { label: 'Radio guide', href: PAGE_PATHS.radios };

/** Why Overcastly exists and how it is paid for (launch order S6): the footer's Company group. */
export const ABOUT: SiteLink = { label: 'About', href: PAGE_PATHS.about };

/** The home page's way to the clubs page (its hero and its club section; job A01 starts here). */
export const SEE_CLUBS: SiteLink = { label: 'See how clubs use it', href: PAGE_PATHS.clubs };

export const SIGN_IN: SiteLink = { label: 'Sign in', href: ADMIN_PATH };

/** "Contact us": where a visitor with a question goes (the FAQ's end, a broken invite on /join). */
export const CONTACT_US: SiteLink = { label: 'Contact us', href: PAGE_PATHS.contact };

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
 * go; layout.tsx `Cta` draws them. The app is in beta, so the hunter's is the beta list. Until
 * club billing opens (CLUB_BILLING.open) nobody can buy a club plan and "Start your free trial"
 * would be untrue: the club's is early access, the beta list with "Club admin or president"
 * chosen. Once it opens, it is CLUB_PRICING.cta, to the admin.
 */
export const CTAS = {
  beta: { label: JOIN_BETA_LABEL, href: betaSignupPath() },
  club: CLUB_BILLING.open
    ? { label: CLUB_PRICING.cta, href: ADMIN_PATH }
    : { label: 'Get club early access', href: betaSignupPath('club_admin') },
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
      RADIO_GUIDE,
      { label: 'FAQ', href: PAGE_PATHS.faq },
    ],
  },
  {
    heading: 'Clubs',
    links: [{ label: 'For clubs', href: PAGE_PATHS.clubs }, SIGN_IN],
  },
  {
    heading: 'Company',
    links: [ABOUT, { label: 'Contact', href: PAGE_PATHS.contact }, SUPPORT_EMAIL_LINK],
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
