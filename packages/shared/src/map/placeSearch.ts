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

import { type GeocodeResult, looksLikeAddress } from './geocode';
import { distanceMeters } from '../tiles/maps';

import {
  ADDRESS_SOURCES,
  PLACE_QUERY_MIN,
  PLACE_RESULT_LIMIT,
  PLACE_SEARCH_SOURCES,
  PLACE_SEARCH_TIMEOUT_MS,
  PLACE_SEARCH_WORDS,
  type PlaceKind,
  type PlaceResult,
  type PlaceSearchOutcome,
  type PlaceSearchSurface,
  type PlaceSource,
  countyName,
  parseCoordinates,
  splitState,
} from './placeSearchWords';
import {
  type Candidate,
  type Fetch,
  SourceFailed,
  searchCensus,
  searchClubGeocode,
  searchPlaces,
} from './placeSources';
import { searchCounties, searchStates, searchTowns } from './placeBoundaries';

export {
  FIND_YOUR_LAND,
  mixedCase,
  parseCoordinates,
  PLACE_QUERY_MIN,
  PLACE_RESULT_LIMIT,
  PLACE_SEARCH_SOURCES,
  PLACE_SEARCH_TIMEOUT_MS,
  PLACE_SEARCH_WORDS,
  PLACE_TILE_ZOOM,
  type PlaceKind,
  type PlaceResult,
  placeSearchOrigins,
  type PlaceSearchOutcome,
  type PlaceSearchSurface,
  type PlaceSource,
  placeView,
  type PlaceView,
  SEARCH_CONTROL,
  splitState,
} from './placeSearchWords';
export { consolidatedName } from './placeBoundaries';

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

/** A typed latitude and longitude as the one result. */
function pointResult(point: { lat: number; lon: number }): PlaceResult {
  return {
    id: 'point',
    kind: 'coordinates',
    name: `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`,
    detail: 'Latitude, longitude',
    center: point,
    bounds: null,
  };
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
  if (point) return { status: 'results', results: [pointResult(point)] };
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
