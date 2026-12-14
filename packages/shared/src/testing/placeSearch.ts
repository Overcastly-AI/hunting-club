// Place search test helpers (testing.ts): canned answers from each source, and a stand-in fetch
// that gives them. Not for production code.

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
    {
      id: 1479019,
      name: 'Macons Corner',
      state: 'VA',
      county: 'Virginia Beach (city)',
      lon: -76.004,
      lat: 36.8,
    },
  ],
  towns: [
    {
      name: 'Macon',
      state: 'Illinois',
      population: 1177,
      bounds: [-89.0098, 39.6925, -88.9835, 39.7274],
    },
    {
      name: 'Macon',
      state: 'Mississippi',
      population: 2582,
      bounds: [-88.5728, 33.0906, -88.5452, 33.1521],
    },
    {
      name: 'Macon',
      state: 'Missouri',
      population: 5457,
      bounds: [-92.5006, 39.7159, -92.4413, 39.7687],
    },
    {
      name: 'Macon',
      state: 'North Carolina',
      population: 110,
      bounds: [-78.0915, 36.4325, -78.0764, 36.446],
    },
    {
      name: 'Macon-Bibb County',
      state: 'Georgia',
      population: 157346,
      bounds: [-83.8921, 32.6606, -83.4894, 32.9528],
    },
  ],
  counties: [
    {
      name: 'Macon',
      state: 'Missouri',
      population: 15209,
      bounds: [-92.858, 39.605, -92.288, 40.037],
    },
    {
      name: 'Macon',
      state: 'Alabama',
      population: 19532,
      bounds: [-86.023, 32.234, -85.434, 32.596],
    },
    {
      name: 'Macon',
      state: 'North Carolina',
      population: 37014,
      bounds: [-83.732, 34.995, -83.109, 35.331],
    },
    {
      name: 'Macon',
      state: 'Illinois',
      population: 103998,
      bounds: [-89.218, 39.653, -88.745, 40.055],
    },
    {
      name: 'Macon',
      state: 'Tennessee',
      population: 25216,
      bounds: [-86.229, 36.412, -85.789, 36.64],
    },
    {
      name: 'Macon',
      state: 'Georgia',
      population: 12082,
      bounds: [-84.256, 32.171, -83.837, 32.531],
    },
  ],
} satisfies PlaceSearchAnswers;

// prettier-ignore

const answerJson = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body }) as Response;

/** A govunits layer's answer: its rows' fields (in govunits' lower case) and their boxes. */
const govunitsAnswer = <T>(
  rows: readonly T[] | undefined,
  attributes: (row: T, i: number) => object,
) =>
  answerJson({
    features: (rows ?? []).map((row, i) => ({
      attributes: attributes(row, i),
      geometry: { rings: boxRings((row as { bounds: Box }).bounds) },
    })),
  });

/** What the Census geocoder or GNIS answers, as `answers` says; undefined for other URLs. */
function addressOrPlaceAnswer(answers: PlaceSearchAnswers, url: string): Response | undefined {
  if (url.includes('geocoding.geo.census.gov'))
    return answerJson({
      result: {
        addressMatches: (answers.census ?? []).map((m) => ({
          matchedAddress: m.matchedAddress,
          coordinates: { x: m.x, y: m.y },
        })),
      },
    });
  if (url.includes('/geonames/'))
    return answerJson({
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
  return undefined;
}

/** What a govunits layer (towns 24, counties 23, states 22) answers; else a 404 body. */
function boundaryAnswer(answers: PlaceSearchAnswers, url: string): Response {
  if (url.includes('/govunits/MapServer/24/'))
    return govunitsAnswer(answers.towns, (t, i) => ({
      place_name: t.name,
      state_name: t.state,
      place_fipscode: String(i),
      population: t.population,
    }));
  if (url.includes('/govunits/MapServer/23/'))
    return govunitsAnswer(answers.counties, (c, i) => ({
      county_name: c.name,
      state_name: c.state,
      stco_fipscode: String(i),
      population: c.population ?? 0,
    }));
  if (url.includes('/govunits/MapServer/22/'))
    return govunitsAnswer(answers.states, (st, i) => ({
      state_name: st.name,
      state_fipscode: String(i),
      population: st.population ?? 0,
    }));
  return answerJson({ error: { code: 404 } });
}

/**
 * A stand-in fetch for the shared place search (placeSearch.ts): it answers each service (by its
 * URL) as `answers` says, nothing where it says nothing, and records each URL asked for.
 */
export function placeSearchFetch(answers: PlaceSearchAnswers) {
  const calls: string[] = [];
  const fetch = async (url: string): Promise<Response> => {
    calls.push(url);
    if (answers.offline) throw new TypeError('Network request failed');
    if (answers.failing) return answerJson({}, 500);
    return addressOrPlaceAnswer(answers, url) ?? boundaryAnswer(answers, url);
  };
  return { fetch, calls };
}
