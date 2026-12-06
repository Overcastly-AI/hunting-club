// Search for a place or an address, to find a club's ground on the map (the app's club map
// editor and the web admin's club maps; UAT 2026-12-05). One module for both, calling free,
// keyless US government services straight from the phone or browser:
// - Street addresses: the U.S. Census Bureau geocoder (geocode.ts). It sends no CORS headers
//   (checked 2026-12-05), so a browser cannot read it: the app asks it straight, and the web
//   admin (signed in, a club member) through the club API's geocode route (UAT 2026-12-06),
//   the one search that reaches our backend. Free users (the app) never call our backend.
// - Towns and other populated places: USGS GNIS (The National Map geonames service, layer 3).
// - Incorporated cities and towns, with their population: USGS National Boundaries (The National
//   Map govunits service, layer 24). GNIS gives every "Macon" alike (one feature class, no
//   population), so this is what puts Macon, GA, over the hamlets of the same name.
// - Counties and states: the same govunits service (layers 23 and 22).
// - "lat, lon" typed in: read on the phone, no signal needed.
// Every answer is data; nothing is sent but what the hunter typed.

import { ClubApiRequestError } from './apiClient';
import {
  CENSUS_GEOCODER,
  censusGeocodeUrl,
  censusMatches,
  type GeocodeResult,
  looksLikeAddress,
} from './geocode';
import { distanceMeters, polygonBounds, TILE_ZOOM_OFFSET, type Bounds } from './maps';
/** The National Map's dynamic services: geographic names (GNIS) and governmental units. */
const USGS_CARTO = 'https://carto.nationalmap.gov/arcgis/rest/services';
const GNIS_PLACES = `${USGS_CARTO}/geonames/MapServer/3/query`;
const USGS_GOVUNITS = `${USGS_CARTO}/govunits/MapServer`;
const USGS_STATES = `${USGS_GOVUNITS}/22/query`;
const USGS_COUNTIES = `${USGS_GOVUNITS}/23/query`;
const USGS_TOWNS = `${USGS_GOVUNITS}/24/query`;

export type PlaceSearchSurface = 'app' | 'web';
/** The services a phone or browser asks itself. */
type PublicSource = 'census' | 'gnis' | 'towns' | 'counties' | 'states';
/** `clubGeocode`: the club API's geocode route, which asks the Census for the web admin. */
export type PlaceSource = PublicSource | 'clubGeocode';

/** The sources a street address goes to; every other query goes to the rest. */
const ADDRESS_SOURCES: readonly PlaceSource[] = ['census', 'clubGeocode'];

/**
 * Where each surface searches. The web admin reaches the Census geocoder through the club API
 * (`clubGeocode`): the Census allows no other site to read its answers (no CORS headers), so a
 * browser's own request would always fail.
 */
export const PLACE_SEARCH_SOURCES: Record<PlaceSearchSurface, readonly PlaceSource[]> = {
  app: ['census', 'gnis', 'towns', 'counties', 'states'],
  web: ['clubGeocode', 'gnis', 'towns', 'counties', 'states'],
};

const SOURCE_URLS: Record<PublicSource, string> = {
  census: CENSUS_GEOCODER,
  gnis: GNIS_PLACES,
  towns: USGS_TOWNS,
  counties: USGS_COUNTIES,
  states: USGS_STATES,
};

const isPublic = (source: PlaceSource): source is PublicSource => source in SOURCE_URLS;

/**
 * The public origins a surface's search calls (the club API's is the club API's own): the web
 * admin's CSP connect-src allows exactly these.
 */
export const placeSearchOrigins = (surface: PlaceSearchSurface): string[] => [
  ...new Set(
    PLACE_SEARCH_SOURCES[surface]
      .filter(isPublic)
      .map((source) => new URL(SOURCE_URLS[source]).origin),
  ),
];

/** The states and territories by postal code, so "Macon, GA" and "Bibb County, Georgia" narrow. */
export const US_STATES: Readonly<Record<string, string>> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas',
  KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts',
  MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina',
  SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia',
  WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico',
}; // prettier-ignore

/** The postal code of a state's name ("Georgia" is GA), for the services that answer in names. */
const STATE_CODES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(US_STATES).map(([code, name]) => [name.toLowerCase(), code]),
);

/** What a result is, which sets how close the map goes (PLACE_TILE_ZOOM). */
export type PlaceKind = 'address' | 'place' | 'county' | 'state' | 'coordinates';

/** The kinds the map fits as a box; the others it centres at PLACE_TILE_ZOOM. */
type BoxKind = 'county' | 'state';

export type PlaceResult = {
  /** Unique within one search's results. */
  id: string;
  kind: PlaceKind;
  /** The row's name: "Milledgeville", "Bibb County", "100 Main St, Macon, GA 31201". */
  name: string;
  /** Its second line: "Baldwin County, GA", "Georgia", "Street address". */
  detail: string;
  center: { lat: number; lon: number };
  /** The box a county or state fills, which the map fits; null for a point. */
  bounds: Bounds | null;
};

export type PlaceSearchOutcome =
  | { status: 'results'; results: PlaceResult[] }
  | { status: 'none' }
  /** No signal: every service was out of reach (or the caller knows it is offline). */
  | { status: 'offline' }
  /** The services answered with errors. */
  | { status: 'error' };

/** The words of search (the app and the web, the same). */
export const PLACE_SEARCH_WORDS = {
  label: 'Search for a place',
  /** The search field's spoken name. */
  field: 'Place or address',
  placeholder: 'Town, county or street address',
  submit: 'Search',
  searching: 'Searching',
  offline: 'Search needs signal. Pan to your land or use your location.',
  none: (query: string) =>
    `Nothing found for "${query}". Try a town or county, with its state: "Macon, GA".`,
  /** A street address the Census does not know. */
  noAddress: (query: string) =>
    `Nothing found for "${query}". Give the house number, street, town and state: "2101 6th St, Tuscaloosa, AL". Or search the town, then pan to your land.`,
  error: 'Search is not answering. Try again, or pan to your land.',
  results: (n: number) => `${n} ${n === 1 ? 'place' : 'places'} found`,
  /** A result row's spoken hint. */
  goTo: 'Moves the map there',
  /** Credit under the results: who answered. */
  credit: 'Search by U.S. Census Bureau and USGS',
} as const;

/**
 * The prompt a club map shows when it has nowhere to open (no fix, no ground, no saved area):
 * never the whole US in silence (UAT 2026-12-05).
 */
export const FIND_YOUR_LAND = {
  title: 'Find your land',
  line: 'Search for the town, county or address near your land, or use your location. Then draw your property line.',
  useLocation: 'Use my location',
  locating: 'Finding you',
  noLocation: 'Location is off or has no fix. Search for your land, or pan to it.',
  dismiss: 'Close search',
} as const;

/** The Search control's spoken name on a club map. */
export const SEARCH_CONTROL = 'Search for a place';

/** How close the map goes for each kind of result, as a tile zoom (256 px tiles). */
export const PLACE_TILE_ZOOM: Record<Exclude<PlaceKind, BoxKind>, number> = {
  address: 17,
  coordinates: 16,
  place: 13,
};

/** Where the map goes for a result: a county's or state's box fitted, else its point at its kind's zoom. */
export type PlaceView =
  | { kind: 'bounds'; bounds: Bounds }
  /** `tileZoom` for the web's plan; `mapZoom` for MapLibre (512 px based). */
  | { kind: 'center'; center: { lat: number; lon: number }; tileZoom: number; mapZoom: number };

export function placeView(result: PlaceResult): PlaceView {
  if (result.bounds) return { kind: 'bounds', bounds: result.bounds };
  const tileZoom = PLACE_TILE_ZOOM[result.kind as Exclude<PlaceKind, BoxKind>];
  return { kind: 'center', center: result.center, tileZoom, mapZoom: tileZoom - TILE_ZOOM_OFFSET };
}

/** At most this many results show. */
export const PLACE_RESULT_LIMIT = 8;
/** A service slower than this counts as out of reach. */
export const PLACE_SEARCH_TIMEOUT_MS = 12_000;
/** Shorter than this, nothing is searched. */
export const PLACE_QUERY_MIN = 2;

/** "40.1, -90.2" or "40.1 -90.2": a point typed in, read without signal. */
export function parseCoordinates(query: string): { lat: number; lon: number } | null {
  const match = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(query);
  if (!match) return null;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/**
 * A name and the state it may end with: "Macon, GA", "Bibb County Georgia". The state is the
 * postal code, or null when none was named.
 */
export function splitState(query: string): { name: string; state: string | null } {
  const trimmed = query.trim().replace(/\s+/g, ' ');
  // "West Virginia" is a state, not West in Virginia.
  if (Object.values(US_STATES).some((n) => n.toLowerCase() === trimmed.toLowerCase()))
    return { name: trimmed, state: null };
  // Longest first, so "Charleston, West Virginia" is in West Virginia.
  const words = Object.entries(US_STATES)
    .flatMap(([code, name]) => [
      [code, code],
      [code, name],
    ])
    .sort((a, b) => b[1]!.length - a[1]!.length);
  for (const [code, word] of words) {
    const match = new RegExp(`^(.+?)[,\\s]+${word!.replace(/ /g, '\\s+')}$`, 'i').exec(trimmed);
    const name = match?.[1]?.trim();
    if (name) return { name, state: code! };
  }
  return { name: trimmed, state: null };
}

/** A name with "County", "Co" or "Parish" taken off its end, for the counties' own names. */
const countyName = (name: string) => name.replace(/[,\s]+(county|co\.?|parish)$/i, '').trim();

/**
 * A name inside an ArcGIS `where`: upper case, its quotes doubled, and LIKE's wildcards taken
 * out, so what was typed is only ever matched as the start of a name.
 */
const likeName = (name: string) => name.toUpperCase().replace(/[%_]/g, '').replace(/'/g, "''");

/** Short words an address keeps in capitals: compass points and state codes. */
const CAPITAL_WORDS = new Set([
  'N',
  'S',
  'E',
  'W',
  'NE',
  'NW',
  'SE',
  'SW',
  ...Object.keys(US_STATES),
]);

/**
 * "100 CHERRY ST NW, MACON, GA" in mixed case, as names read on the map: "100 Cherry St NW, Macon,
 * GA". Letters on a number stay as an address writes them: "2101 6th St", "12B Elm St".
 */
export const mixedCase = (text: string): string =>
  text.replace(/(\d?)([A-Za-z]+)/g, (_, digit: string, word: string) => {
    if (digit)
      return digit + (/^(st|nd|rd|th)$/i.test(word) ? word.toLowerCase() : word.toUpperCase());
    return CAPITAL_WORDS.has(word.toUpperCase())
      ? word.toUpperCase()
      : word[0]!.toUpperCase() + word.slice(1).toLowerCase();
  });

type Fetch = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;

/** Why a source gave nothing: out of reach, or an answer that was an error. */
class SourceFailed extends Error {
  constructor(readonly offline: boolean) {
    super(offline ? 'offline' : 'error');
  }
}

async function getJson(fetcher: Fetch, url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetcher(url, { signal: controller.signal });
  } catch {
    // No connection, DNS or TLS failure, or too slow: the service is out of reach.
    throw new SourceFailed(true);
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new SourceFailed(false);
  try {
    const body = (await response.json()) as unknown;
    // ArcGIS answers its own errors with 200 and an `error`.
    if (body && typeof body === 'object' && 'error' in body) throw new SourceFailed(false);
    return body;
  } catch (e) {
    throw e instanceof SourceFailed ? e : new SourceFailed(false);
  }
}

const arcgisQuery = (base: string, params: Record<string, string>) =>
  `${base}?${new URLSearchParams({ ...params, outSR: '4326', f: 'json' }).toString()}`;

type Feature = { attributes?: Record<string, unknown>; geometry?: Record<string, unknown> };
const featuresOf = (body: unknown): Feature[] =>
  (body as { features?: Feature[] } | null)?.features ?? [];
const text = (value: unknown) => (typeof value === 'string' ? value : '');
/** A govunits field: the service names its fields in upper case, and answers in lower case. */
const fieldOf = (f: Feature) => (key: string) => {
  const a = f.attributes ?? {};
  return a[key] ?? a[key.toLowerCase()];
};
/** A polygon's box, or null for a feature with no outline to fit. */
const ringsBox = (f: Feature): Bounds | null => {
  try {
    return polygonBounds({ coordinates: f.geometry?.rings });
  } catch {
    return null;
  }
};
const boxCenter = ([west, south, east, north]: Bounds) => ({
  lat: (south + north) / 2,
  lon: (west + east) / 2,
});

/**
 * A result as a source found it, with what ranks it: its people (0 where the source has no
 * count, as GNIS has not), the other name it goes by (Macon-Bibb County is also Macon), and an
 * incorporated town's box, by which the same town from GNIS is known.
 */
type Candidate = {
  result: PlaceResult;
  population: number;
  alias: string | null;
  /** GNIS's own id: one place in several counties comes once per county with the same id. */
  gazId?: string;
  townBox?: Bounds;
  /** The state's postal code, where the result is in one. */
  state: string | null;
};

/** Street addresses found, the app's way and the web's alike, as results. */
const addressCandidates = (found: readonly GeocodeResult[]): Candidate[] =>
  found.map(({ label, lat, lon }, i) => ({
    result: {
      id: `address:${i}`,
      kind: 'address',
      name: mixedCase(label),
      detail: 'Street address',
      center: { lat, lon },
      bounds: null,
    },
    population: 0,
    alias: null,
    state: null,
  }));

/** The app: the Census geocoder, asked straight. */
async function searchCensus(fetcher: Fetch, query: string, timeoutMs: number) {
  return addressCandidates(
    censusMatches(await getJson(fetcher, censusGeocodeUrl(query), timeoutMs)),
  );
}

/**
 * The web admin: the club API's geocode route (`PlaceSearchOptions.geocode`). No connection or
 * no answer in time is out of reach, like any service; an answer that is an error is an error.
 */
async function searchClubGeocode(
  geocode: PlaceSearchOptions['geocode'],
  query: string,
  timeoutMs: number,
) {
  if (!geocode) throw new SourceFailed(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SourceFailed(true)), timeoutMs);
  });
  try {
    return addressCandidates(await Promise.race([geocode(query.trim()), late]));
  } catch (e) {
    if (e instanceof SourceFailed) throw e;
    throw new SourceFailed(e instanceof ClubApiRequestError && e.code === 'network');
  } finally {
    clearTimeout(timer);
  }
}

/** GNIS's county as a result's second line: "Bibb County"; an independent city by its name. */
const countyLine = (county: string) =>
  /\s*\(city\)$/i.test(county)
    ? county.replace(/\s*\(city\)$/i, '')
    : county
      ? `${county} County`
      : '';

async function searchPlaces(fetcher: Fetch, query: string, timeoutMs: number) {
  const { name, state } = splitState(query);
  const where =
    `UPPER(gaz_name) LIKE '${likeName(name)}%'` + (state ? ` AND state_alpha = '${state}'` : '');
  const url = arcgisQuery(GNIS_PLACES, {
    where,
    outFields: 'gaz_id,gaz_name,state_alpha,county_name',
    returnGeometry: 'true',
    orderByFields: 'gaz_name',
    resultRecordCount: String(PLACE_RESULT_LIMIT * 3),
  });
  return featuresOf(await getJson(fetcher, url, timeoutMs)).flatMap((f): Candidate[] => {
    const a = f.attributes ?? {};
    const points = (f.geometry?.points ?? []) as [number, number][];
    const [lon, lat] = points[0] ?? [];
    if (typeof lon !== 'number' || typeof lat !== 'number') return [];
    const gazId = String(a.gaz_id ?? `${text(a.gaz_name)}|${text(a.state_alpha)}|${lon},${lat}`);
    const result: PlaceResult = {
      id: `place:${gazId}`,
      kind: 'place',
      name: text(a.gaz_name),
      detail: [countyLine(text(a.county_name)), text(a.state_alpha)].filter(Boolean).join(', '),
      center: { lat, lon },
      bounds: null,
    };
    return [{ result, population: 0, alias: null, gazId, state: text(a.state_alpha) || null }];
  });
}

/**
 * The name a consolidated city-county also goes by: "Macon-Bibb County" is Macon, and
 * "Athens-Clarke County unified government (balance)" is Athens. A plain hyphenated town
 * ("Winston-Salem") has none.
 */
export function consolidatedName(name: string): string | null {
  if (!/\b(county|parish|metro|metropolitan|government)\b/i.test(name)) return null;
  const first = /^([^-/]+)[-/]/.exec(name)?.[1]?.trim();
  return first || null;
}

/** Incorporated cities and towns, with their population, to rank GNIS's places by. */
async function searchTowns(fetcher: Fetch, query: string, timeoutMs: number) {
  const { name, state } = splitState(query);
  const where =
    `UPPER(PLACE_NAME) LIKE '${likeName(name)}%'` +
    (state ? ` AND UPPER(STATE_NAME) = '${likeName(US_STATES[state]!)}'` : '');
  const url = arcgisQuery(USGS_TOWNS, {
    where,
    outFields: 'PLACE_NAME,STATE_NAME,PLACE_FIPSCODE,POPULATION',
    returnGeometry: 'true',
    // A town's box is how its GNIS point is known: about 100 m, four decimals.
    maxAllowableOffset: '0.001',
    geometryPrecision: '4',
    orderByFields: 'PLACE_NAME',
    resultRecordCount: String(PLACE_RESULT_LIMIT * 2),
  });
  return featuresOf(await getJson(fetcher, url, timeoutMs)).flatMap((f): Candidate[] => {
    const field = fieldOf(f);
    const box = ringsBox(f);
    if (!box) return [];
    const town = text(field('PLACE_NAME')).replace(/\s*\(balance\)$/i, '');
    const stateName = text(field('STATE_NAME'));
    const result: PlaceResult = {
      id: `town:${stateName}|${text(field('PLACE_FIPSCODE')) || town}`,
      kind: 'place',
      name: town,
      detail: stateName,
      center: boxCenter(box),
      bounds: null,
    };
    return [
      {
        result,
        population: Number(field('POPULATION')) || 0,
        alias: consolidatedName(town),
        townBox: box,
        state: STATE_CODES[stateName.toLowerCase()] ?? null,
      },
    ];
  });
}

async function searchCounties(fetcher: Fetch, query: string, timeoutMs: number) {
  const { name, state } = splitState(query);
  const county = countyName(name);
  if (!county) return [];
  const where =
    `UPPER(COUNTY_NAME) LIKE '${likeName(county)}%'` +
    (state ? ` AND UPPER(STATE_NAME) = '${likeName(US_STATES[state]!)}'` : '');
  const url = arcgisQuery(USGS_COUNTIES, {
    where,
    outFields: 'COUNTY_NAME,STATE_NAME,STCO_FIPSCODE,POPULATION',
    returnGeometry: 'true',
    // A rough outline is enough to fit the map: about a kilometre, three decimals.
    maxAllowableOffset: '0.01',
    geometryPrecision: '3',
    orderByFields: 'COUNTY_NAME',
    resultRecordCount: String(PLACE_RESULT_LIMIT),
  });
  return featuresOf(await getJson(fetcher, url, timeoutMs)).flatMap((f): Candidate[] => {
    const field = (key: string) => text(fieldOf(f)(key));
    const bounds = ringsBox(f);
    if (!bounds) return [];
    const result: PlaceResult = {
      id: `county:${field('STCO_FIPSCODE') || `${field('COUNTY_NAME')}|${field('STATE_NAME')}`}`,
      kind: 'county',
      name: `${field('COUNTY_NAME')} County`,
      detail: field('STATE_NAME'),
      center: boxCenter(bounds),
      bounds,
    };
    return [
      {
        result,
        population: Number(fieldOf(f)('POPULATION')) || 0,
        alias: null,
        state: STATE_CODES[field('STATE_NAME').toLowerCase()] ?? null,
      },
    ];
  });
}

/** States, when no state was named ("Georgia", "West Virginia"). */
async function searchStates(fetcher: Fetch, query: string, timeoutMs: number) {
  const { name, state } = splitState(query);
  if (state) return [];
  const url = arcgisQuery(USGS_STATES, {
    where: `UPPER(STATE_NAME) LIKE '${likeName(name)}%'`,
    outFields: 'STATE_NAME,STATE_FIPSCODE,POPULATION',
    returnGeometry: 'true',
    // A state's box is all the map needs: about 5 km, two decimals.
    maxAllowableOffset: '0.05',
    geometryPrecision: '2',
    orderByFields: 'STATE_NAME',
    resultRecordCount: String(PLACE_RESULT_LIMIT),
  });
  return featuresOf(await getJson(fetcher, url, timeoutMs)).flatMap((f): Candidate[] => {
    const field = (key: string) => text(fieldOf(f)(key));
    const bounds = ringsBox(f);
    if (!bounds) return [];
    const result: PlaceResult = {
      id: `state:${field('STATE_FIPSCODE') || field('STATE_NAME')}`,
      kind: 'state',
      name: field('STATE_NAME'),
      detail: 'State',
      center: boxCenter(bounds),
      bounds,
    };
    return [
      {
        result,
        population: Number(fieldOf(f)('POPULATION')) || 0,
        alias: null,
        state: STATE_CODES[field('STATE_NAME').toLowerCase()] ?? null,
      },
    ];
  });
}

/** A GNIS point this far outside an incorporated town's box is still that town (degrees). */
const SAME_TOWN_SLACK_DEG = 0.02;

/** A name as ranking compares it: lower case, words only, "County" or "Parish" off the end. */
const matchName = (name: string) =>
  countyName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const namesOf = (c: Candidate) => [c.result.name, ...(c.alias ? [c.alias] : [])].map(matchName);

/**
 * The same place from several sources shows once: a GNIS place in several counties (one id),
 * and an incorporated town GNIS also has (the same name or the name it also goes by, in the same
 * state, its GNIS point inside the town's box), which lends GNIS's row its population.
 */
function mergeSamePlaces(candidates: readonly Candidate[]): Candidate[] {
  const seen = new Set<string>();
  const places = candidates.flatMap((c) => {
    if (c.gazId === undefined) return [c];
    if (seen.has(c.gazId)) return [];
    seen.add(c.gazId);
    return [{ ...c }];
  });
  return places.filter((town) => {
    const box = town.townBox;
    if (!box) return true;
    const [west, south, east, north] = box;
    const names = namesOf(town);
    const same = places.filter(
      (p) =>
        p.gazId !== undefined &&
        p.state === town.state &&
        names.includes(matchName(p.result.name)) &&
        p.result.center.lon >= west - SAME_TOWN_SLACK_DEG &&
        p.result.center.lon <= east + SAME_TOWN_SLACK_DEG &&
        p.result.center.lat >= south - SAME_TOWN_SLACK_DEG &&
        p.result.center.lat <= north + SAME_TOWN_SLACK_DEG,
    );
    same.forEach((p) => {
      p.population = Math.max(p.population, town.population);
    });
    return same.length === 0;
  });
}

/** How a result's name meets what was typed: 0 exact, 1 its start, 2 inside it, 3 neither. */
function matchOf(c: Candidate, typed: string): number {
  const names = namesOf(c);
  if (names.includes(typed)) return 0;
  if (names.some((n) => n.startsWith(typed))) return 1;
  if (names.some((n) => n.includes(typed))) return 2;
  return 3;
}

/**
 * Which kinds come first, among results that match alike: a street address or a typed point,
 * then cities and towns (incorporated or not), then counties, then states; counties first when
 * a county was asked for ("Bibb County").
 */
export const PLACE_KIND_ORDER: Record<'town' | 'county', readonly PlaceKind[]> = {
  town: ['address', 'coordinates', 'place', 'county', 'state'],
  county: ['address', 'coordinates', 'county', 'place', 'state'],
};

/** A point the search ranks nearer results first from: your fix, else the map's middle. */
export type PlaceSearchNear = { lat: number; lon: number };

/**
 * Ranks what the sources found, best first: how the name matches what was typed, then its kind
 * (PLACE_KIND_ORDER), then the nearer to `near` when known, then the more people (so with no
 * location Macon, GA, the city of 157,000, comes before the hamlets called Macon), then A–Z.
 */
function rankPlaces(
  candidates: readonly Candidate[],
  query: string,
  near: PlaceSearchNear | null,
): PlaceResult[] {
  const typed = matchName(splitState(query).name);
  const kinds = PLACE_KIND_ORDER[/\b(county|co\.?|parish)\b/i.test(query) ? 'county' : 'town'];
  const keyed = mergeSamePlaces(candidates).map((c) => ({
    c,
    match: matchOf(c, typed),
    kind: kinds.indexOf(c.result.kind),
    distance: near ? distanceMeters(near, c.result.center) : 0,
  }));
  keyed.sort(
    (a, b) =>
      a.match - b.match ||
      a.kind - b.kind ||
      a.distance - b.distance ||
      b.c.population - a.c.population ||
      a.c.result.name.localeCompare(b.c.result.name) ||
      a.c.result.detail.localeCompare(b.c.result.detail),
  );
  return keyed.map(({ c }) => c.result);
}

export type PlaceSearchOptions = {
  surface: PlaceSearchSurface;
  /** Where nearer results rank first (placeSearchNear); null or left out: by size alone. */
  near?: PlaceSearchNear | null;
  /** The platform's fetch (a test's stand-in). */
  fetch?: Fetch;
  /** False when the phone or browser knows it has no signal: no request is made. */
  online?: boolean;
  /**
   * The web admin's street address lookup: the club API's geocode route for the signed-in
   * admin's club (`clubGeocode`). The app leaves it out: it asks the Census itself.
   */
  geocode?: (address: string) => Promise<readonly GeocodeResult[]>;
  timeoutMs?: number;
};

/**
 * What a search plate ranks from: your fix when the phone or browser has one, else the middle of
 * the map, unless the map is still asking to find your land (its middle is then nowhere chosen).
 */
export function placeSearchNear(
  you: PlaceSearchNear | null | undefined,
  mapCenter: PlaceSearchNear | null | undefined,
  mode: 'findLand' | 'search',
): PlaceSearchNear | null {
  return you ?? (mode === 'search' ? (mapCenter ?? null) : null);
}

/**
 * Searches for `query`: a typed point at once (offline too), else the surface's sources at once,
 * merged and ranked (rankPlaces), at most PLACE_RESULT_LIMIT. Offline only when every source was
 * out of reach; an error only when none answered and at least one said why.
 */
export async function searchPlace(
  query: string,
  options: PlaceSearchOptions,
): Promise<PlaceSearchOutcome> {
  const point = parseCoordinates(query);
  if (point) {
    const name = `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`;
    return {
      status: 'results',
      results: [
        {
          id: 'point',
          kind: 'coordinates',
          name,
          detail: 'Latitude, longitude',
          center: point,
          bounds: null,
        },
      ],
    };
  }
  if (query.trim().length < PLACE_QUERY_MIN) return { status: 'none' };
  if (options.online === false) return { status: 'offline' };
  const fetcher: Fetch = options.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? PLACE_SEARCH_TIMEOUT_MS;
  const address = looksLikeAddress(query);
  const sources = PLACE_SEARCH_SOURCES[options.surface].filter((source) =>
    // A street address goes to the Census geocoder only; a name never does.
    ADDRESS_SOURCES.includes(source) ? address : !address,
  );
  if (sources.length === 0) return { status: 'none' };
  const run: Record<PlaceSource, () => Promise<Candidate[]>> = {
    census: () => searchCensus(fetcher, query, timeoutMs),
    clubGeocode: () => searchClubGeocode(options.geocode, query, timeoutMs),
    gnis: () => searchPlaces(fetcher, query, timeoutMs),
    towns: () => searchTowns(fetcher, query, timeoutMs),
    counties: () => searchCounties(fetcher, query, timeoutMs),
    states: () => searchStates(fetcher, query, timeoutMs),
  };
  const settled = await Promise.allSettled(sources.map((source) => run[source]()));
  const found = settled.flatMap((s) => (s.status === 'fulfilled' ? [s.value] : []));
  const results = rankPlaces(found.flat(), query, options.near ?? null).slice(
    0,
    PLACE_RESULT_LIMIT,
  );
  if (results.length) return { status: 'results', results };
  if (found.length) return { status: 'none' };
  const failures = settled.flatMap((s) => (s.status === 'rejected' ? [s.reason as unknown] : []));
  return failures.every((f) => f instanceof SourceFailed && f.offline)
    ? { status: 'offline' }
    : { status: 'error' };
}

/** What a search's outcome says (null: the results list says it). */
export function placeSearchMessage(outcome: PlaceSearchOutcome, query: string): string | null {
  if (outcome.status === 'offline') return PLACE_SEARCH_WORDS.offline;
  if (outcome.status === 'error') return PLACE_SEARCH_WORDS.error;
  if (outcome.status === 'none')
    return (looksLikeAddress(query) ? PLACE_SEARCH_WORDS.noAddress : PLACE_SEARCH_WORDS.none)(
      query.trim(),
    );
  return null;
}

/** A search asked and what came back, as a search plate keeps it. */
export type PlaceSearched = { query: string; outcome: PlaceSearchOutcome };

/**
 * A search plate's runner (the app's PlaceSearchPlate and the web admin's PlaceSearch): only the
 * newest search's answer counts, so a slow earlier one never replaces it (null: overtaken).
 * `near` is where the plate's map is as each search is asked (placeSearchNear).
 */
export function newestPlaceSearch(options: PlaceSearchOptions) {
  let newest = 0;
  return async (query: string, near?: PlaceSearchNear | null): Promise<PlaceSearched | null> => {
    const id = ++newest;
    const outcome = await searchPlace(query, { ...options, near: near ?? options.near ?? null });
    return id === newest ? { query, outcome } : null;
  };
}

/** What a search plate shows for its last search: the places found, or the plain-words message. */
export function placeSearchShown(searched: PlaceSearched | null): {
  results: readonly PlaceResult[];
  message: string | null;
} {
  if (!searched) return { results: [], message: null };
  const { outcome, query } = searched;
  return {
    results: outcome.status === 'results' ? outcome.results : [],
    message: placeSearchMessage(outcome, query),
  };
}
