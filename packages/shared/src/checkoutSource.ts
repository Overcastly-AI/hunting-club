// Checkout source tagging (product order item 3): where a club's Stripe Checkout was started from.
// A link into the web admin carries it as `?src=` (a site CTA id, web_admin or app); the web admin
// sends it with the Checkout request, the club API puts it on the Checkout Session's metadata and
// on checkout_started. One rule for both (checkoutSource), so the web and the API never disagree.
// Plain code, no zod: the app and the site's links import it too.

/** The admin link's query parameter that names the source. */
export const CHECKOUT_SOURCE_PARAM = 'src';

/** The sources our own links set (a site CTA sets its own id). */
export const CHECKOUT_SOURCES = {
  /** No `src`, or one that breaks CHECKOUT_SOURCE_PATTERN. */
  direct: 'direct',
  webAdmin: 'web_admin',
  /** The app's links into the web admin. */
  app: 'app',
} as const;

/** A source as kept: 1 to 40 of a-z, 0-9, `_` and `-`. */
export const CHECKOUT_SOURCE_PATTERN = /^[a-z0-9_-]{1,40}$/;

/** The source as kept: `raw` when it is a well-formed source, else "direct". */
export function checkoutSource(raw: unknown): string {
  return typeof raw === 'string' && CHECKOUT_SOURCE_PATTERN.test(raw)
    ? raw
    : CHECKOUT_SOURCES.direct;
}

/** The source a page's URL names (its `src` parameter), as kept. */
export function checkoutSourceOf(href: string): string {
  let raw: string | null = null;
  try {
    raw = new URL(href).searchParams.get(CHECKOUT_SOURCE_PARAM);
  } catch {
    // Not a URL: no source.
  }
  return checkoutSource(raw);
}
