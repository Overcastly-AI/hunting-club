// Place search's sources per surface, result shapes, words and query reading (placeSearch.ts).

import { US_STATES } from '../usStates';
import { CENSUS_GEOCODER } from './geocode';
import { TILE_ZOOM_OFFSET, type Bounds } from '../tiles/maps';

/** The National Map's dynamic services: geographic names (GNIS) and governmental units. */
const USGS_CARTO = 'https://carto.nationalmap.gov/arcgis/rest/services';

export const GNIS_PLACES = `${USGS_CARTO}/geonames/MapServer/3/query`;

const USGS_GOVUNITS = `${USGS_CARTO}/govunits/MapServer`;

export const USGS_STATES = `${USGS_GOVUNITS}/22/query`;

export const USGS_COUNTIES = `${USGS_GOVUNITS}/23/query`;

export const USGS_TOWNS = `${USGS_GOVUNITS}/24/query`;

export type PlaceSearchSurface = 'app' | 'web';

/** The services a phone or browser asks itself. */
type PublicSource = 'census' | 'gnis' | 'towns' | 'counties' | 'states';

/** `clubGeocode`: the club API's geocode route, which asks the Census for the web admin. */
export type PlaceSource = PublicSource | 'clubGeocode';

/** The sources a street address goes to; every other query goes to the rest. */
export const ADDRESS_SOURCES: readonly PlaceSource[] = ['census', 'clubGeocode'];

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

/** The postal code of a state's name ("Georgia" is GA), for the services that answer in names. */
export const STATE_CODES: Readonly<Record<string, string>> = Object.fromEntries(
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
export const countyName = (name: string) =>
  name.replace(/[,\s]+(county|co\.?|parish)$/i, '').trim();

/**
 * A name inside an ArcGIS `where`: upper case, its quotes doubled, and LIKE's wildcards taken
 * out, so what was typed is only ever matched as the start of a name.
 */
export const likeName = (name: string) =>
  name.toUpperCase().replace(/[%_]/g, '').replace(/'/g, "''");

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
