// Test helpers shared by the app, web and package tests. Not for production code.
import type { SignedInUser } from './cognito';
import { ClubApiRequestError, type ClubApiClient } from './apiClient';
import { atClubLimit } from './clubChoice';
import { CLUBS_PER_USER_MAX } from './limits';
import type { Polygon } from './fields';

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

/**
 * Names the single-line rule refuses (singleLineText): a line break, a carriage return, a tab, a
 * NUL, an escape (a terminal colour code), a C1 control and the Unicode line separator, each
 * inside the name (an edge one is trimmed away). Every input test of a name uses this one list.
 */
export const NOT_ONE_LINE_NAMES = [
  'North\nRidge',
  'North\rRidge',
  'North\tRidge',
  'North\u0000Ridge',
  'North\u001b[31mRidge',
  'North\u0085Ridge',
  'North\u2028Ridge',
] as const;

/** A closed ring of `corners` (the first repeated last), as GeoJSON stores it. */
const closedRing = (corners: [lon: number, lat: number][]) => [...corners, corners[0]!];

/** A small square in the middle of TEST_SQUARE: a hole in it. */
const TEST_SQUARE_HOLE: [lon: number, lat: number][] = [
  [-90.003, 40.003],
  [-90.001, 40.003],
  [-90.001, 40.001],
  [-90.003, 40.001],
];

/**
 * Shapes of good corners that are not one outline (ONE_OUTLINE, propertyLine.ts), which the club
 * API refuses on create and update: TEST_SQUARE with a hole, TEST_SQUARE and a second square
 * beside it, and one part with a hole. Every input test of a shape's outline uses this one list.
 */
export const NOT_ONE_OUTLINE_SHAPES: readonly Polygon[] = [
  { type: 'Polygon', coordinates: [closedRing(TEST_SQUARE), closedRing(TEST_SQUARE_HOLE)] },
  {
    type: 'MultiPolygon',
    coordinates: [
      [closedRing(TEST_SQUARE)],
      [closedRing(TEST_SQUARE.map(([lon, lat]) => [lon + 0.01, lat]))],
    ],
  },
  { type: 'MultiPolygon', coordinates: [[closedRing(TEST_SQUARE), closedRing(TEST_SQUARE_HOLE)]] },
];

type Box = [west: number, south: number, east: number, north: number];

/** What the place search's services answer in a test (placeSearchFetch). */
export type PlaceSearchAnswers = {
  /** The Census geocoder's address matches. */
  census?: { matchedAddress: string; x: number; y: number }[];
  /**
   * GNIS populated places. `id` is GNIS's own (each row its own place unless given): a place
   * in several counties comes once per county with one id.
   */
  gnis?: { id?: number; name: string; state: string; county: string; lon: number; lat: number }[];
  /** Incorporated cities and towns (govunits), each with its state's name, people and box. */
  towns?: { name: string; state: string; population: number; bounds: Box }[];
  /** Counties, each with its box. */
  counties?: { name: string; state: string; bounds: Box; population?: number }[];
  /** States, each with its box. */
  states?: { name: string; bounds: Box; population?: number }[];
  /** Every request fails as with no signal. */
  offline?: boolean;
  /** Every service answers 500. */
  failing?: boolean;
};

/** A box as an ArcGIS polygon's one ring. */
const boxRings = ([w, s, e, n]: Box) => [
  [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
    [w, s],
  ],
];

/**
 * Macon, GA (GNIS id 332301, Bibb County), as USGS answers it (checked 2026-12-05): the city is
 * GNIS's Macon in Bibb County and govunits' incorporated "Macon-Bibb County".
 */
export const MACON_GA = {
  id: 332301,
  name: 'Macon',
  state: 'GA',
  county: 'Bibb',
  lon: -83.632,
  lat: 32.841,
};

/** Bibb County, Georgia, the county Macon is in, its box as govunits outlines it. */
export const BIBB_COUNTY = {
  name: 'Bibb',
  state: 'Georgia',
  bounds: [-83.89, 32.66, -83.49, 32.95] as Box,
  population: 157346,
};

/**
 * What USGS answers "Macon" with (checked 2026-12-05, coordinates rounded): GNIS's populated
 * places named Macon or starting so, A–Z with the ties in its own order (Macon, GA, sixteenth),
 * govunits' incorporated towns, and its counties called Macon (none of them Macon's county).
 */
export const MACON_SEARCH = {
  gnis: [
    { id: 508521, name: 'Macon', state: 'KY', county: 'Hart', lon: -86.02, lat: 37.331 },
    { id: 412810, name: 'Macon', state: 'IL', county: 'Macon', lon: -88.997, lat: 39.713 },
    { id: 1378632, name: 'Macon', state: 'TX', county: 'Franklin', lon: -95.128, lat: 33.089 },
    { id: 396834, name: 'Macon', state: 'ID', county: 'Camas', lon: -114.545, lat: 43.327 },
    { id: 631303, name: 'Macon', state: 'MI', county: 'Lenawee', lon: -83.868, lat: 42.066 },
    { id: 1292459, name: 'Macon', state: 'TN', county: 'Fayette', lon: -89.49, lat: 35.153 },
    { id: 673046, name: 'Macon', state: 'MS', county: 'Noxubee', lon: -88.561, lat: 33.105 },
    { id: 989216, name: 'Macon', state: 'NC', county: 'Warren', lon: -78.084, lat: 36.439 },
    { id: 1042873, name: 'Macon', state: 'OH', county: 'Brown', lon: -83.728, lat: 38.965 },
    { id: 735708, name: 'Macon', state: 'MO', county: 'Macon', lon: -92.473, lat: 39.742 },
    { id: 307815, name: 'Macon', state: 'FL', county: 'Leon', lon: -84.279, lat: 30.495 },
    { id: 830988, name: 'Macon', state: 'NE', county: 'Franklin', lon: -98.953, lat: 40.205 },
    { id: 773793, name: 'Macon', state: 'MT', county: 'Roosevelt', lon: -105.519, lat: 48.11 },
    { id: 57102, name: 'Macon', state: 'AR', county: 'Pulaski', lon: -92.168, lat: 34.92 },
    { id: 1499699, name: 'Macon', state: 'VA', county: 'Powhatan', lon: -77.962, lat: 37.522 },
    MACON_GA,
    { id: 166222, name: 'Macon', state: 'AL', county: 'Calhoun', lon: -86.077, lat: 33.731 },
    { id: 77575, name: 'Macon Lake', state: 'AR', county: 'Chicot', lon: -91.325, lat: 33.429 },
    { id: 1479019, name: 'Macons Corner', state: 'VA', county: 'Virginia Beach (city)', lon: -76.004, lat: 36.8 },
  ],
  towns: [
    { name: 'Macon', state: 'Illinois', population: 1177, bounds: [-89.0098, 39.6925, -88.9835, 39.7274] },
    { name: 'Macon', state: 'Mississippi', population: 2582, bounds: [-88.5728, 33.0906, -88.5452, 33.1521] },
    { name: 'Macon', state: 'Missouri', population: 5457, bounds: [-92.5006, 39.7159, -92.4413, 39.7687] },
    { name: 'Macon', state: 'North Carolina', population: 110, bounds: [-78.0915, 36.4325, -78.0764, 36.446] },
    { name: 'Macon-Bibb County', state: 'Georgia', population: 157346, bounds: [-83.8921, 32.6606, -83.4894, 32.9528] },
  ],
  counties: [
    { name: 'Macon', state: 'Missouri', population: 15209, bounds: [-92.858, 39.605, -92.288, 40.037] },
    { name: 'Macon', state: 'Alabama', population: 19532, bounds: [-86.023, 32.234, -85.434, 32.596] },
    { name: 'Macon', state: 'North Carolina', population: 37014, bounds: [-83.732, 34.995, -83.109, 35.331] },
    { name: 'Macon', state: 'Illinois', population: 103998, bounds: [-89.218, 39.653, -88.745, 40.055] },
    { name: 'Macon', state: 'Tennessee', population: 25216, bounds: [-86.229, 36.412, -85.789, 36.64] },
    { name: 'Macon', state: 'Georgia', population: 12082, bounds: [-84.256, 32.171, -83.837, 32.531] },
  ],
} satisfies PlaceSearchAnswers; // prettier-ignore

/**
 * A stand-in fetch for the shared place search (placeSearch.ts): it answers each service (by its
 * URL) as `answers` says, nothing where it says nothing, and records each URL asked for.
 */
export function placeSearchFetch(answers: PlaceSearchAnswers) {
  const calls: string[] = [];
  const json = (body: unknown, status = 200) =>
    ({ ok: status < 400, status, json: async () => body }) as Response;
  // govunits answers its fields in lower case.
  const govunits = <T>(rows: readonly T[] | undefined, attributes: (row: T, i: number) => object) =>
    json({
      features: (rows ?? []).map((row, i) => ({
        attributes: attributes(row, i),
        geometry: { rings: boxRings((row as { bounds: Box }).bounds) },
      })),
    });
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
            gaz_id: p.id ?? i + 1,
            gaz_name: p.name,
            state_alpha: p.state,
            county_name: p.county,
          },
          geometry: { points: [[p.lon, p.lat]] },
        })),
      });
    if (url.includes('/govunits/MapServer/24/'))
      return govunits(answers.towns, (t, i) => ({
        place_name: t.name,
        state_name: t.state,
        place_fipscode: String(i),
        population: t.population,
      }));
    if (url.includes('/govunits/MapServer/23/'))
      return govunits(answers.counties, (c, i) => ({
        county_name: c.name,
        state_name: c.state,
        stco_fipscode: String(i),
        population: c.population ?? 0,
      }));
    if (url.includes('/govunits/MapServer/22/'))
      return govunits(answers.states, (st, i) => ({
        state_name: st.name,
        state_fipscode: String(i),
        population: st.population ?? 0,
      }));
    return json({ error: { code: 404 } });
  };
  return { fetch, calls };
}

/** The URL a stand-in fetch was asked for, whichever form fetch's first argument took. */
export function fetchedUrl(input: string | URL | Request): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

/** Club API calls about the account rather than one club: no club id comes first. */
const ACCOUNT_CALLS: ReadonlySet<string> = new Set<keyof ClubApiClient>([
  'listPlans',
  'listMyClubs',
  'deleteMyAccount',
  'createClub',
  'redeemInvite',
  'getOperatorStatus',
  'listContactMessages',
  'getSiteVisits',
]);

/**
 * One fake club service over several one-club fakes (the club switcher's tests, web and app): a
 * call about a club goes to that club's fake, `forClub` picking it by the call's first argument
 * (the club id); account calls go to `account`; GET /me/clubs lists every club's. Create club is
 * the caller's to override (where a new club goes, and the club limit).
 */
export function routeClubCalls<T extends ClubApiClient>(
  account: T,
  forClub: (clubId: unknown) => ClubApiClient,
  all: () => readonly ClubApiClient[],
): ClubApiClient {
  const routed = Object.fromEntries(
    Object.entries(account).map(([name, call]) => [
      name,
      ACCOUNT_CALLS.has(name)
        ? call
        : (clubId: unknown, ...rest: unknown[]) =>
            (forClub(clubId)[name as keyof ClubApiClient] as (...args: unknown[]) => unknown)(
              clubId,
              ...rest,
            ),
    ]),
  ) as unknown as ClubApiClient;
  return {
    ...routed,
    async listMyClubs() {
      return (await Promise.all(all().map((client) => client.listMyClubs()))).flat();
    },
  };
}

/**
 * A fake club service's Create club, held to the club limit as the club API holds it: refuses
 * (409 club_limit) once `userId` created CLUBS_PER_USER_MAX of `clubs`.
 */
export function refuseOverClubLimit(
  clubs: readonly { createdBy?: string | null | undefined }[],
  userId: string,
): void {
  if (atClubLimit(clubs, userId))
    throw new ClubApiRequestError(
      'club_limit',
      409,
      `one account can create up to ${CLUBS_PER_USER_MAX} clubs`,
    );
}
