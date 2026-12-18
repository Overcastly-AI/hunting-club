// Street addresses, looked up with the U.S. Census Bureau geocoder (one-line address, public
// domain). One definition for both ways to it: the app asks the Census itself (placeSearch.ts),
// and the web admin asks the club API's geocode route (API_PATHS.geocode, packages/api), which
// asks the Census for it, because the Census sends no CORS headers and a browser cannot read it.
// A typed address is personal data: neither way logs it.
import { z } from 'zod';
import { HOUR_MS } from '../time';

/** The U.S. Census Bureau's one-line address geocoder. */
export const CENSUS_GEOCODER = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress';

/** The club API's geocode route (`GET API_PATHS.geocode?q=`). */
export const GEOCODE = {
  /** The query parameter carrying the one-line address. */
  queryParam: 'q',
  /** Longest address the route takes (the longest US one-line address is far shorter). */
  maxLength: 200,
  /**
   * How long the route waits for the Census: well inside the club API Lambda's timeout and the
   * browser's wait for a search (PLACE_SEARCH_TIMEOUT_MS), so it answers before either gives up.
   */
  upstreamTimeoutMs: 6_000,
  /** How long the browser keeps an answer (private: this account's browser only). */
  cacheSeconds: 86_400,
  /**
   * Searches per account (across its clubs) in a fixed window; more are answered 429
   * `rate_limited` and the Census is not asked. Far more than a person types, a wall for a script.
   */
  rateLimit: { max: 60, windowMs: HOUR_MS },
} as const;

/**
 * A street address starts with its house number, then a word with a letter in it: "100 Main St,
 * Macon, GA", a numbered street too ("2101 6th St Tuscaloosa": UAT 2026-12-06 found nothing, as
 * it went to the place names), and "37-12 80th St". Never a point typed in ("32.8 -83.6").
 */
export const looksLikeAddress = (query: string): boolean =>
  /^\s*\d+[a-z]?(?:-\d+[a-z]?)?\s+\S*[a-z]/i.test(query);

/** A street address found: the Census's own words for it and where it is. */
export const GeocodeResultSchema = z.object({
  label: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
export type GeocodeResult = z.infer<typeof GeocodeResultSchema>;

/** The geocode route's answer. */
export const GeocodeResponseSchema = z.object({ results: z.array(GeocodeResultSchema) });
export type GeocodeResponse = z.infer<typeof GeocodeResponseSchema>;

/**
 * The one-line address the geocode route takes: trimmed, at most GEOCODE.maxLength, and shaped
 * like a street address (looksLikeAddress). Anything else is refused before the Census is asked.
 */
export const GeocodeQuerySchema = z
  .string()
  .trim()
  .max(GEOCODE.maxLength, `an address is at most ${GEOCODE.maxLength} characters`)
  .refine(looksLikeAddress, 'a street address starts with its house number');

/** The Census geocoder's URL for a one-line address. */
export const censusGeocodeUrl = (address: string): string =>
  `${CENSUS_GEOCODER}?${new URLSearchParams({
    address: address.trim(),
    benchmark: 'Public_AR_Current',
    format: 'json',
  }).toString()}`;

/** The addresses in the Census geocoder's answer; a match with no point is left out. */
export function censusMatches(body: unknown): GeocodeResult[] {
  const matches = (
    body as {
      result?: {
        addressMatches?: { matchedAddress?: unknown; coordinates?: { x?: unknown; y?: unknown } }[];
      };
    } | null
  )?.result?.addressMatches;
  if (!Array.isArray(matches)) return [];
  return matches.flatMap((match) => {
    const parsed = GeocodeResultSchema.safeParse({
      label: match?.matchedAddress,
      lat: match?.coordinates?.y,
      lon: match?.coordinates?.x,
    });
    return parsed.success ? [parsed.data] : [];
  });
}
