// The geocode route's upstream: a street address, looked up by the U.S. Census Bureau geocoder
// for the web admin (the Census sends no CORS headers, so a browser cannot ask it). The URL,
// the limits and what is kept of the answer are @huntclub/shared geocode.ts, as the app's.
// The address is personal data: it is never logged, nor put in an error's message.
import { ClubDataError } from '@huntclub/club-data';
import {
  censusGeocodeUrl,
  censusMatches,
  GEOCODE,
  type GeocodeResult,
  withDeadline,
} from '@huntclub/shared';

/** The slice of `fetch` the route uses (a test's stand-in). */
export type GeocodeFetch = (
  url: string,
  init: { signal: AbortSignal; headers: Record<string, string> },
) => Promise<Pick<Response, 'ok' | 'json'>>;

/** Private: one account's browser keeps the answer a day; nothing shared caches it. */
export const GEOCODE_HEADERS = {
  'cache-control': `private, max-age=${GEOCODE.cacheSeconds}`,
  vary: 'authorization',
} as const;

/**
 * Asks the Census for `address` (already checked by GeocodeQuerySchema) and returns only
 * `{label, lat, lon}` per match. No answer within GEOCODE.upstreamTimeoutMs, no connection, or
 * an answer that is an error is `upstream` (502).
 */
export async function geocodeAddress(
  fetcher: GeocodeFetch,
  address: string,
): Promise<GeocodeResult[]> {
  try {
    return await withDeadline(GEOCODE.upstreamTimeoutMs, async (signal) => {
      const response = await fetcher(censusGeocodeUrl(address), {
        signal,
        headers: { accept: 'application/json' },
      });
      if (!response.ok) throw new Error('census answered an error');
      return censusMatches(await response.json());
    });
  } catch {
    throw new ClubDataError('upstream', 'the address service is not answering');
  }
}
