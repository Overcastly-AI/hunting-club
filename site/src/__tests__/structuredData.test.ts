import { APP_DESCRIPTION, APP_NAME, CLUB_PRICING } from '@huntclub/shared';
import { FAQ } from '../faq';
import { renderJoin, renderNotFound, renderPage } from '../render';
import { PAGE_PATHS, ROUTES, SITE_LOGO, SITE_ORIGIN } from '../routes';
import { jsonLd, STRUCTURED_DATA } from '../structuredData';
import { assets } from './fixtures';

/** The JSON-LD objects in a page. */
const dataIn = (html: string) =>
  [...html.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)].map(
    (m) => JSON.parse(m[1]!) as Record<string, unknown>,
  );

describe('structured data (JSON-LD)', () => {
  it('describes the organization, site and app on the home page, and the app on Download', () => {
    const types = (path: (typeof ROUTES)[number]['path']) =>
      dataIn(renderPage(path, assets)).map((d) => d['@type']);
    expect(types(PAGE_PATHS.home)).toEqual(['Organization', 'WebSite', 'SoftwareApplication']);
    expect(types(PAGE_PATHS.download)).toEqual(['SoftwareApplication']);
    expect(types(PAGE_PATHS.faq)).toEqual(['FAQPage']);
    for (const route of ROUTES) {
      if (!STRUCTURED_DATA[route.path]) expect(types(route.path)).toEqual([]);
    }
    expect(dataIn(renderNotFound(assets))).toEqual([]);
    expect(dataIn(renderJoin(assets, '/assets/join.js'))).toEqual([]);
  });

  it('says the app is free on iOS (iPhone only for now), with no ratings, reviews or store link', () => {
    const [org, site, app] = dataIn(renderPage(PAGE_PATHS.home, assets));
    expect(org).toMatchObject({ url: SITE_ORIGIN, logo: `${SITE_ORIGIN}/${SITE_LOGO.file}` });
    expect(site).toMatchObject({ url: SITE_ORIGIN });
    expect(app).toMatchObject({
      description: APP_DESCRIPTION,
      operatingSystem: 'iOS',
      applicationCategory: 'SportsApplication',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      // Launch order S3: the publisher is Overcastly, the same organization.
      publisher: { '@type': 'Organization', name: org!.name, url: SITE_ORIGIN },
    });
    // The currency is the one clubs pay in (CLUB_PRICING), never retyped.
    expect(app!.offers).toMatchObject({ priceCurrency: CLUB_PRICING.currency.toUpperCase() });
    expect([org!.name, site!.name, app!.name]).toEqual([APP_NAME, APP_NAME, APP_NAME]);
    expect(APP_NAME).toBe('Overcastly');
    for (const data of Object.values(STRUCTURED_DATA).flat()) {
      expect(JSON.stringify(data)).not.toMatch(/aggregateRating|"review|ratingValue|downloadUrl/i);
    }
  });

  it('lists the FAQ page questions and answers exactly as the page shows them', () => {
    const [faqPage] = dataIn(renderPage(PAGE_PATHS.faq, assets));
    expect(faqPage!.mainEntity).toEqual(
      FAQ.map((i) => ({
        '@type': 'Question',
        name: i.q,
        acceptedAnswer: { '@type': 'Answer', text: i.a },
      })),
    );
  });

  it('cannot end its script tag early', () => {
    expect(jsonLd({ name: '</script><script>alert(1)' })).not.toContain('<');
  });
});
