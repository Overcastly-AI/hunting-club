// Checkout source tagging (product order item 3): the one rule the web admin and the club API keep
// a link's `src` by, and the app's tagged links.
import { adminUrl, WEB_DOMAINS } from '../app';
import { CheckoutRequestSchema } from '../api';
import {
  CHECKOUT_SOURCE_PARAM,
  CHECKOUT_SOURCES,
  checkoutSource,
  checkoutSourceOf,
} from '../checkoutSource';

describe('checkoutSource', () => {
  it.each(['pricing_cta', 'web_admin', 'app', 'hero-cta-2', 'a'.repeat(40)])('keeps %s', (src) =>
    expect(checkoutSource(src)).toBe(src),
  );

  it.each([undefined, null, 42, '', 'a'.repeat(41), 'Pricing', 'cta two', 'cta.x', 'ü'])(
    'makes %p "direct"',
    (src) => expect(checkoutSource(src)).toBe(CHECKOUT_SOURCES.direct),
  );
});

describe('checkoutSourceOf (the admin link)', () => {
  it('reads src from the query, before the hash route', () => {
    expect(checkoutSourceOf('https://x.test/app/?src=pricing_cta#/billing')).toBe('pricing_cta');
    expect(checkoutSourceOf('https://x.test/app/#/billing')).toBe('direct');
    expect(checkoutSourceOf('https://x.test/app/?src=BAD#/billing')).toBe('direct');
    expect(checkoutSourceOf('not a url')).toBe('direct');
  });

  it('reads back what the app’s links set', () => {
    const link = adminUrl('dev', 'billing', CHECKOUT_SOURCES.app);
    expect(link).toBe(`https://${WEB_DOMAINS.dev}/app/?${CHECKOUT_SOURCE_PARAM}=app#/billing`);
    expect(checkoutSourceOf(link)).toBe('app');
    expect(adminUrl('dev', undefined, CHECKOUT_SOURCES.webAdmin)).toBe(
      `https://${WEB_DOMAINS.dev}/app/?src=web_admin`,
    );
  });
});

describe('CheckoutRequestSchema.source', () => {
  it('keeps a well-formed source, and makes none or a bad one "direct", never a refusal', () => {
    const parse = (source: unknown) =>
      CheckoutRequestSchema.parse({ planId: 'club_standard', source }).source;
    expect(parse('pricing_cta')).toBe('pricing_cta');
    expect(parse(undefined)).toBe('direct');
    expect(parse('x'.repeat(41))).toBe('direct');
    expect(parse({ not: 'a string' })).toBe('direct');
  });
});
