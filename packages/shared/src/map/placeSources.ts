// Place search's reads of each source (placeSearch.ts): the JSON fetch with its deadline, the
// ArcGIS query helpers, and the address and GNIS place searches.

import { ClubApiRequestError } from '../api/apiClient';
import { censusGeocodeUrl, censusMatches, type GeocodeResult } from './geocode';
import { withDeadline } from '../api/http';
import { polygonBounds, type Bounds } from '../tiles/maps';

import {
  GNIS_PLACES,
  PLACE_RESULT_LIMIT,
  type PlaceResult,
  likeName,
  mixedCase,
  splitState,
} from './placeSearchWords';
import type { PlaceSearchOptions } from './placeSearch';

export type Fetch = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;

/** Why a source gave nothing: out of reach, or an answer that was an error. */
export class SourceFailed extends Error {
  constructor(readonly offline: boolean) {
    super(offline ? 'offline' : 'error');
  }
}

export async function getJson(fetcher: Fetch, url: string, timeoutMs: number): Promise<unknown> {
  let response: Response;
  try {
    response = await withDeadline(timeoutMs, (signal) => fetcher(url, { signal }));
  } catch {
    // No connection, DNS or TLS failure, or too slow: the service is out of reach.
    throw new SourceFailed(true);
  }
  if (!response.ok) throw new SourceFailed(false);
  try {
    const body = await response.json();
    // ArcGIS answers its own errors with 200 and an `error`.
    if (body && typeof body === 'object' && 'error' in body) throw new SourceFailed(false);
    return body;
  } catch (e) {
    throw e instanceof SourceFailed ? e : new SourceFailed(false);
  }
}

export const arcgisQuery = (base: string, params: Record<string, string>) =>
  `${base}?${new URLSearchParams({ ...params, outSR: '4326', f: 'json' }).toString()}`;

type Feature = { attributes?: Record<string, unknown>; geometry?: Record<string, unknown> };

export const featuresOf = (body: unknown): Feature[] =>
  (body as { features?: Feature[] } | null)?.features ?? [];

export const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** A govunits field: the service names its fields in upper case, and answers in lower case. */
export const fieldOf = (f: Feature) => (key: string) => {
  const a = f.attributes ?? {};
  return a[key] ?? a[key.toLowerCase()];
};

/** A polygon's box, or null for a feature with no outline to fit. */
export const ringsBox = (f: Feature): Bounds | null => {
  try {
    return polygonBounds({ coordinates: f.geometry?.rings });
  } catch {
    return null;
  }
};

export const boxCenter = ([west, south, east, north]: Bounds) => ({
  lat: (south + north) / 2,
  lon: (west + east) / 2,
});

/**
 * A result as a source found it, with what ranks it: its people (0 where the source has no
 * count, as GNIS has not), the other name it goes by (Macon-Bibb County is also Macon), and an
 * incorporated town's box, by which the same town from GNIS is known.
 */
export type Candidate = {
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
export async function searchCensus(fetcher: Fetch, query: string, timeoutMs: number) {
  return addressCandidates(
    censusMatches(await getJson(fetcher, censusGeocodeUrl(query), timeoutMs)),
  );
}

/**
 * The web admin: the club API's geocode route (`PlaceSearchOptions.geocode`). No connection or
 * no answer in time is out of reach, like any service; an answer that is an error is an error.
 */
export async function searchClubGeocode(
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

export async function searchPlaces(fetcher: Fetch, query: string, timeoutMs: number) {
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
    const id = a.gaz_id;
    const gazId =
      typeof id === 'string' || typeof id === 'number'
        ? String(id)
        : `${text(a.gaz_name)}|${text(a.state_alpha)}|${lon},${lat}`;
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
