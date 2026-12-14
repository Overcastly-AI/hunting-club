// JSON-LD for search engines (schema.org): only facts the product can back. No ratings
// or reviews until real ones exist, and no download URL until the store listings do.
import { APP_DESCRIPTION, APP_NAME, CLUB_PRICING } from '@huntclub/shared';
import { FAQ } from './faq';
import { PAGE_PATHS, SITE_LOGO, SITE_ORIGIN } from './routes';

const CONTEXT = 'https://schema.org';

export const ORGANIZATION = {
  '@context': CONTEXT,
  '@type': 'Organization',
  name: APP_NAME,
  url: SITE_ORIGIN,
  logo: `${SITE_ORIGIN}/${SITE_LOGO.file}`,
} as const;

export const WEBSITE = {
  '@context': CONTEXT,
  '@type': 'WebSite',
  name: APP_NAME,
  url: SITE_ORIGIN,
} as const;

export const SOFTWARE_APPLICATION = {
  '@context': CONTEXT,
  '@type': 'SoftwareApplication',
  name: APP_NAME,
  description: APP_DESCRIPTION,
  operatingSystem: 'iOS',
  applicationCategory: 'SportsApplication',
  // The publisher (launch order S3): Overcastly, the organization on the home page.
  publisher: { '@type': 'Organization', name: ORGANIZATION.name, url: ORGANIZATION.url },
  // The app is free; its price is in the currency clubs pay in (ISO 4217, upper case).
  offers: { '@type': 'Offer', price: '0', priceCurrency: CLUB_PRICING.currency.toUpperCase() },
} as const;

/** The FAQ page's questions and answers (the same source as the page). */
export const FAQ_PAGE = {
  '@context': CONTEXT,
  '@type': 'FAQPage',
  mainEntity: FAQ.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: { '@type': 'Answer', text: item.a },
  })),
} as const;

/** The structured data each page carries (none on the others). */
export const STRUCTURED_DATA: Readonly<Record<string, readonly object[]>> = {
  [PAGE_PATHS.home]: [ORGANIZATION, WEBSITE, SOFTWARE_APPLICATION],
  [PAGE_PATHS.download]: [SOFTWARE_APPLICATION],
  [PAGE_PATHS.faq]: [FAQ_PAGE],
};

/** JSON for an inline `<script type="application/ld+json">`: `<` escaped so it cannot end the script. */
export const jsonLd = (data: object) => JSON.stringify(data).replace(/</g, '\\u003c');
