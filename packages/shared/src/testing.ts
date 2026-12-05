// Test helpers shared by the app, web and package tests. Not for production code.
import type { SignedInUser } from './cognito';

/** An unsigned JWT carrying `sub` and `email`, as Cognito's ID token does. */
export function fakeIdToken(user: SignedInUser): string {
  const part = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${part({ alg: 'none' })}.${part({ sub: user.userId, ...(user.email ? { email: user.email } : {}) })}.`;
}

/**
 * A square of corners about a quarter mile on a side at 40° N (some 30 acres), clockwise from
 * the north-west, [lon, lat]: a shape every editor test draws.
 */
export const TEST_SQUARE: [lon: number, lat: number][] = [
  [-90.004, 40.004],
  [-90, 40.004],
  [-90, 40],
  [-90.004, 40],
];

/** What the place search's services answer in a test (placeSearchFetch). */
export type PlaceSearchAnswers = {
  /** The Census geocoder's address matches. */
  census?: { matchedAddress: string; x: number; y: number }[];
  /** GNIS populated places. */
  gnis?: { name: string; state: string; county: string; lon: number; lat: number }[];
  /** Counties, each with its box. */
  counties?: { name: string; state: string; bounds: [number, number, number, number] }[];
  /** Every request fails as with no signal. */
  offline?: boolean;
  /** Every service answers 500. */
  failing?: boolean;
};

/**
 * A stand-in fetch for the shared place search (placeSearch.ts): it answers each service (by its
 * URL) as `answers` says, nothing where it says nothing, and records each URL asked for.
 */
export function placeSearchFetch(answers: PlaceSearchAnswers) {
  const calls: string[] = [];
  const json = (body: unknown, status = 200) =>
    ({ ok: status < 400, status, json: async () => body }) as Response;
  const fetch = async (url: string): Promise<Response> => {
    calls.push(url);
    if (answers.offline) throw new TypeError('Network request failed');
    if (answers.failing) return json({}, 500);
    if (url.includes('geocoding.geo.census.gov'))
      return json({
        result: {
          addressMatches: (answers.census ?? []).map((m) => ({
            matchedAddress: m.matchedAddress,
            coordinates: { x: m.x, y: m.y },
          })),
        },
      });
    if (url.includes('/geonames/'))
      return json({
        features: (answers.gnis ?? []).map((p, i) => ({
          attributes: {
            gaz_id: i + 1,
            gaz_name: p.name,
            state_alpha: p.state,
            county_name: p.county,
          },
          geometry: { points: [[p.lon, p.lat]] },
        })),
      });
    if (url.includes('/govunits/'))
      return json({
        features: (answers.counties ?? []).map((c, i) => {
          const [w, s, e, n] = c.bounds;
          return {
            attributes: { county_name: c.name, state_name: c.state, stco_fipscode: String(i) },
            geometry: {
              rings: [
                [
                  [w, s],
                  [e, s],
                  [e, n],
                  [w, n],
                  [w, s],
                ],
              ],
            },
          };
        }),
      });
    return json({ error: { code: 404 } });
  };
  return { fetch, calls };
}
