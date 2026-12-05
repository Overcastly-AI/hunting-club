// Search for a place or an address, to find a club's ground on the map (the app's club map
// editor and the web admin's club maps; UAT 2026-12-05). One module for both, calling free,
// keyless US government services straight from the phone or browser, never our backend:
// - Street addresses: the U.S. Census Bureau geocoder (one-line address, public domain). It
//   sends no CORS headers (checked 2026-12-05), so a browser cannot read it: the app uses it,
//   the web admin does not (PLACE_SEARCH_SOURCES).
// - Towns and other populated places: USGS GNIS (The National Map geonames service, layer 3).
// - Counties: USGS National Boundaries (The National Map govunits service, layer 23).
// - "lat, lon" typed in: read on the phone, no signal needed.
// Every answer is data; nothing is sent but what the hunter typed.

import { polygonBounds, TILE_ZOOM_OFFSET, type Bounds } from './maps';

/** The U.S. Census Bureau's geocoder. */
const CENSUS_GEOCODER = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress';
/** The National Map's dynamic services: geographic names (GNIS) and governmental units. */
const USGS_CARTO = 'https://carto.nationalmap.gov/arcgis/rest/services';
const GNIS_PLACES = `${USGS_CARTO}/geonames/MapServer/3/query`;
const USGS_COUNTIES = `${USGS_CARTO}/govunits/MapServer/23/query`;

export type PlaceSearchSurface = 'app' | 'web';
export type PlaceSource = 'census' | 'gnis' | 'counties';

/**
 * Where each surface searches. The web admin leaves out the Census geocoder: it allows no other
 * site to read its answers (no CORS headers), so a browser's request would always fail.
 */
export const PLACE_SEARCH_SOURCES: Record<PlaceSearchSurface, readonly PlaceSource[]> = {
  app: ['census', 'gnis', 'counties'],
  web: ['gnis', 'counties'],
};

const SOURCE_URLS: Record<PlaceSource, string> = {
  census: CENSUS_GEOCODER,
  gnis: GNIS_PLACES,
  counties: USGS_COUNTIES,
};

/** The origins a surface's search calls: the web admin's CSP connect-src allows exactly these. */
export const placeSearchOrigins = (surface: PlaceSearchSurface): string[] => [
  ...new Set(PLACE_SEARCH_SOURCES[surface].map((source) => new URL(SOURCE_URLS[source]).origin)),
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

/** What a result is, which sets how close the map goes (PLACE_TILE_ZOOM). */
export type PlaceKind = 'address' | 'place' | 'county' | 'coordinates';

export type PlaceResult = {
  /** Unique within one search's results. */
  id: string;
  kind: PlaceKind;
  /** The row's name: "Milledgeville", "Bibb County", "100 Main St, Macon, GA 31201". */
  name: string;
  /** Its second line: "Baldwin County, GA", "Georgia", "Street address". */
  detail: string;
  center: { lat: number; lon: number };
  /** The box a county fills, which the map fits; null for a point. */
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
  placeholder: {
    app: 'Town, county or street address',
    web: 'Town, county or place',
  } satisfies Record<PlaceSearchSurface, string>,
  submit: 'Search',
  searching: 'Searching',
  offline: 'Search needs signal. Pan to your land or use your location.',
  none: (query: string) =>
    `Nothing found for "${query}". Try a town or county, with its state: "Macon, GA".`,
  error: 'Search is not answering. Try again, or pan to your land.',
  /** The web admin, asked for a street address it cannot look up (no Census geocoder there). */
  webAddress:
    'Street addresses search in the app. Here, search the town or county, then pan to your land.',
  results: (n: number) => `${n} ${n === 1 ? 'place' : 'places'} found`,
  /** A result row's spoken hint. */
  goTo: 'Moves the map there',
  /** Credit under the results: who answered. */
  credit: {
    app: 'Search by U.S. Census Bureau and USGS',
    web: 'Search by USGS',
  } satisfies Record<PlaceSearchSurface, string>,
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
export const PLACE_TILE_ZOOM: Record<Exclude<PlaceKind, 'county'>, number> = {
  address: 17,
  coordinates: 16,
  place: 13,
};

/** Where the map goes for a result: a county's box fitted, else its point at its kind's zoom. */
export type PlaceView =
  | { kind: 'bounds'; bounds: Bounds }
  /** `tileZoom` for the web's plan; `mapZoom` for MapLibre (512 px based). */
  | { kind: 'center'; center: { lat: number; lon: number }; tileZoom: number; mapZoom: number };

export function placeView(result: PlaceResult): PlaceView {
  if (result.bounds) return { kind: 'bounds', bounds: result.bounds };
  const tileZoom = PLACE_TILE_ZOOM[result.kind as Exclude<PlaceKind, 'county'>];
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

/** A street address starts with its house number ("100 Main St, Macon, GA"). */
export const looksLikeAddress = (query: string): boolean => /^\s*\d+[a-z]?\s+\D/i.test(query);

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

/** "100 CHERRY ST NW, MACON, GA" in mixed case, as names read on the map: "100 Cherry St NW, Macon, GA". */
export const mixedCase = (text: string): string =>
  text.replace(/[A-Za-z]+/g, (word) =>
    CAPITAL_WORDS.has(word.toUpperCase())
      ? word.toUpperCase()
      : word[0]!.toUpperCase() + word.slice(1).toLowerCase(),
  );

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

async function searchCensus(fetcher: Fetch, query: string, timeoutMs: number) {
  const url = `${CENSUS_GEOCODER}?${new URLSearchParams({
    address: query.trim(),
    benchmark: 'Public_AR_Current',
    format: 'json',
  }).toString()}`;
  const body = (await getJson(fetcher, url, timeoutMs)) as {
    result?: {
      addressMatches?: { matchedAddress?: string; coordinates?: { x?: number; y?: number } }[];
    };
  };
  return (body.result?.addressMatches ?? []).flatMap((match, i): PlaceResult[] => {
    const { x, y } = match.coordinates ?? {};
    if (typeof x !== 'number' || typeof y !== 'number') return [];
    return [
      {
        id: `address:${i}`,
        kind: 'address',
        name: mixedCase(text(match.matchedAddress)),
        detail: 'Street address',
        center: { lat: y, lon: x },
        bounds: null,
      },
    ];
  });
}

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
  const seen = new Set<string>();
  // A place in several counties comes once per county: it shows once, in its first.
  return featuresOf(await getJson(fetcher, url, timeoutMs)).flatMap((f): PlaceResult[] => {
    const a = f.attributes ?? {};
    const points = (f.geometry?.points ?? []) as [number, number][];
    const [lon, lat] = points[0] ?? [];
    const key = `${text(a.gaz_name)}|${text(a.state_alpha)}`;
    if (typeof lon !== 'number' || typeof lat !== 'number' || seen.has(key)) return [];
    seen.add(key);
    return [
      {
        id: `place:${text(a.gaz_id) || String(a.gaz_id ?? key)}`,
        kind: 'place',
        name: text(a.gaz_name),
        detail: [a.county_name ? `${text(a.county_name)} County` : '', text(a.state_alpha)]
          .filter(Boolean)
          .join(', '),
        center: { lat, lon },
        bounds: null,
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
    outFields: 'COUNTY_NAME,STATE_NAME,STCO_FIPSCODE',
    returnGeometry: 'true',
    // A rough outline is enough to fit the map: about a kilometre, three decimals.
    maxAllowableOffset: '0.01',
    geometryPrecision: '3',
    orderByFields: 'COUNTY_NAME',
    resultRecordCount: String(PLACE_RESULT_LIMIT),
  });
  return featuresOf(await getJson(fetcher, url, timeoutMs)).flatMap((f): PlaceResult[] => {
    const a = f.attributes ?? {};
    // The service names its fields in lower case in answers.
    const field = (key: string) => text(a[key] ?? a[key.toLowerCase()]);
    let bounds: Bounds;
    try {
      bounds = polygonBounds({ coordinates: f.geometry?.rings });
    } catch {
      return [];
    }
    const [west, south, east, north] = bounds;
    return [
      {
        id: `county:${field('STCO_FIPSCODE') || `${field('COUNTY_NAME')}|${field('STATE_NAME')}`}`,
        kind: 'county',
        name: `${field('COUNTY_NAME')} County`,
        detail: field('STATE_NAME'),
        center: { lat: (south + north) / 2, lon: (west + east) / 2 },
        bounds,
      },
    ];
  });
}

export type PlaceSearchOptions = {
  surface: PlaceSearchSurface;
  /** The platform's fetch (a test's stand-in). */
  fetch?: Fetch;
  /** False when the phone or browser knows it has no signal: no request is made. */
  online?: boolean;
  timeoutMs?: number;
};

/**
 * Searches for `query`: a typed point at once (offline too), else the surface's sources at once,
 * merged (addresses first, then counties when a county was asked for, else towns first), at most
 * PLACE_RESULT_LIMIT. Offline only when every source was out of reach; an error only when none
 * answered and at least one said why.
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
    source === 'census' ? address : !address,
  );
  if (sources.length === 0) return { status: 'none' };
  const askCounty = /\b(county|co\.?|parish)\b/i.test(query);
  const run: Record<PlaceSource, () => Promise<PlaceResult[]>> = {
    census: () => searchCensus(fetcher, query, timeoutMs),
    gnis: () => searchPlaces(fetcher, query, timeoutMs),
    counties: () => searchCounties(fetcher, query, timeoutMs),
  };
  const settled = await Promise.allSettled(sources.map((source) => run[source]()));
  const found = new Map<PlaceSource, PlaceResult[]>();
  settled.forEach((s, i) => {
    if (s.status === 'fulfilled') found.set(sources[i]!, s.value);
  });
  const order: PlaceSource[] = askCounty
    ? ['census', 'counties', 'gnis']
    : ['census', 'gnis', 'counties'];
  const results = order.flatMap((source) => found.get(source) ?? []).slice(0, PLACE_RESULT_LIMIT);
  if (results.length) return { status: 'results', results };
  if (found.size) return { status: 'none' };
  const failures = settled.flatMap((s) => (s.status === 'rejected' ? [s.reason as unknown] : []));
  return failures.every((f) => f instanceof SourceFailed && f.offline)
    ? { status: 'offline' }
    : { status: 'error' };
}

/** What a search's outcome says (null: the results list says it). */
export function placeSearchMessage(
  outcome: PlaceSearchOutcome,
  query: string,
  surface: PlaceSearchSurface,
): string | null {
  if (outcome.status === 'offline') return PLACE_SEARCH_WORDS.offline;
  if (outcome.status === 'error') return PLACE_SEARCH_WORDS.error;
  if (outcome.status === 'none')
    return surface === 'web' && looksLikeAddress(query)
      ? PLACE_SEARCH_WORDS.webAddress
      : PLACE_SEARCH_WORDS.none(query.trim());
  return null;
}

/** A search asked and what came back, as a search plate keeps it. */
export type PlaceSearched = { query: string; outcome: PlaceSearchOutcome };

/**
 * A search plate's runner (the app's PlaceSearchPlate and the web admin's PlaceSearch): only the
 * newest search's answer counts, so a slow earlier one never replaces it (null: overtaken).
 */
export function newestPlaceSearch(options: PlaceSearchOptions) {
  let newest = 0;
  return async (query: string): Promise<PlaceSearched | null> => {
    const id = ++newest;
    const outcome = await searchPlace(query, options);
    return id === newest ? { query, outcome } : null;
  };
}

/** What a search plate shows for its last search: the places found, or the plain-words message. */
export function placeSearchShown(
  searched: PlaceSearched | null,
  surface: PlaceSearchSurface,
): { results: readonly PlaceResult[]; message: string | null } {
  if (!searched) return { results: [], message: null };
  const { outcome, query } = searched;
  return {
    results: outcome.status === 'results' ? outcome.results : [],
    message: placeSearchMessage(outcome, query, surface),
  };
}
