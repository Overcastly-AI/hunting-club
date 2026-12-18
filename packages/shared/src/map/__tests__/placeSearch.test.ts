// The shared place search (the app's club map editor and the web admin's club maps), against a
// stand-in for the public services: results, nothing found, no signal and errors, and fly-to.

import { ClubApiRequestError } from '../../api/apiClient';
import { looksLikeAddress } from '../geocode';
import {
  mixedCase,
  parseCoordinates,
  PLACE_RESULT_LIMIT,
  PLACE_SEARCH_WORDS,
  placeSearchMessage,
  placeSearchOrigins,
  searchPlace,
  splitState,
  type PlaceSearchOptions,
} from '../placeSearch';
import { BIBB_COUNTY as BIBB, MACON_GA as MACON, placeSearchFetch } from '../../testing';

import { shown } from '../../testing/placeSearchFixtures';

/** The `where` a search asked one service (by its URL path) with. */
const whereOf = (calls: readonly string[], path: string) =>
  new URL(calls.filter((url) => url.includes(path)).at(-1)!).searchParams.get('where');

describe('reading what was typed', () => {
  it('reads a point typed in, a street address, and a state on the end', () => {
    expect(parseCoordinates('32.84, -83.63')).toEqual({ lat: 32.84, lon: -83.63 });
    expect(parseCoordinates('32.84 -83.63')).toEqual({ lat: 32.84, lon: -83.63 });
    expect(parseCoordinates('95, 10')).toBeNull();
    expect(parseCoordinates('Macon')).toBeNull();
    expect(looksLikeAddress('100 Cherry St, Macon, GA')).toBe(true);
    expect(looksLikeAddress('Macon, GA')).toBe(false);
    expect(looksLikeAddress('2101 6th St Tuscaloosa')).toBe(true);
    expect(looksLikeAddress('37-12 80th St, Queens, NY')).toBe(true);
    expect(looksLikeAddress('32.84 -83.63')).toBe(false);
    expect(looksLikeAddress('40 -90')).toBe(false);
    expect(splitState('Macon, GA')).toEqual({ name: 'Macon', state: 'GA' });
    expect(splitState('Bibb County Georgia')).toEqual({ name: 'Bibb County', state: 'GA' });
    expect(splitState('West Virginia')).toEqual({ name: 'West Virginia', state: null });
    expect(splitState('Macon')).toEqual({ name: 'Macon', state: null });
    expect(splitState('Charleston, West Virginia')).toEqual({ name: 'Charleston', state: 'WV' });
    expect(mixedCase('100 CHERRY ST NW, MACON, GA, 31201')).toBe(
      '100 Cherry St NW, Macon, GA, 31201',
    );
    expect(mixedCase('2101 6TH ST, TUSCALOOSA, AL, 35401')).toBe(
      '2101 6th St, Tuscaloosa, AL, 35401',
    );
    expect(mixedCase('12b 21ST AVE, 3RD FLOOR')).toBe('12B 21st Ave, 3rd Floor');
  });
});

describe('searchPlace', () => {
  it('finds towns and counties from USGS, towns first unless a county was asked for', async () => {
    const { fetch, calls } = placeSearchFetch({ gnis: [MACON], counties: [BIBB] });
    const outcome = await searchPlace('Macon', { surface: 'web', fetch });
    expect(outcome).toEqual({
      status: 'results',
      results: [
        expect.objectContaining({ kind: 'place', name: 'Macon', detail: 'Bibb County, GA' }),
        expect.objectContaining({ kind: 'county', name: 'Bibb County', detail: 'Georgia' }),
      ],
    });
    // Only the public USGS services, never our backend; and no address lookup for a name.
    expect(calls.every((url) => url.startsWith('https://carto.nationalmap.gov/'))).toBe(true);
    const county = await searchPlace('Bibb County, GA', { surface: 'web', fetch });
    expect(county.status === 'results' && county.results[0]!.kind).toBe('county');
    // The state narrows them, and what was typed is matched as a name, never as SQL.
    expect(whereOf(calls, '/govunits/MapServer/23/')).toBe(
      "UPPER(COUNTY_NAME) LIKE 'BIBB%' AND UPPER(STATE_NAME) = 'GEORGIA'",
    );
    expect(whereOf(calls, '/govunits/MapServer/24/')).toBe(
      "UPPER(PLACE_NAME) LIKE 'BIBB COUNTY%' AND UPPER(STATE_NAME) = 'GEORGIA'",
    );
    // A state was named, so no state is looked for.
    expect(calls.filter((url) => url.includes('/govunits/MapServer/22/'))).toHaveLength(1);
    await searchPlace("O'Brien%", { surface: 'web', fetch });
    expect(whereOf(calls, '/geonames/')).toBe("UPPER(gaz_name) LIKE 'O''BRIEN%'");
    expect(whereOf(calls, '/govunits/MapServer/22/')).toBe("UPPER(STATE_NAME) LIKE 'O''BRIEN%'");
  });

  it('shows a place in several counties once, and at most the limit', async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      ...MACON,
      id: 1000 + i,
      county: `C${i}`,
      state: `S${i}`,
    }));
    // GNIS gives a place in two counties as two rows with one id (Atlanta in DeKalb and Fulton).
    const { fetch } = placeSearchFetch({ gnis: [MACON, { ...MACON, county: 'Jones' }, ...many] });
    const outcome = await searchPlace('Macon', { surface: 'app', fetch });
    if (outcome.status !== 'results') throw new Error(outcome.status);
    expect(outcome.results).toHaveLength(PLACE_RESULT_LIMIT);
    expect(outcome.results.filter((r) => r.detail.endsWith('GA'))).toHaveLength(1);
  });
});

describe('searchPlace', () => {
  it('keeps different places of one name in one state apart (GNIS ids)', async () => {
    const hill = { name: 'Pleasant Hill', state: 'GA' };
    expect(
      await shown('Pleasant Hill', {
        gnis: [
          { ...hill, id: 320853, county: 'Gwinnett', lon: -84.122, lat: 33.941 },
          { ...hill, id: 353165, county: 'Union', lon: -83.986, lat: 34.894 },
        ],
      }),
    ).toEqual(['Pleasant Hill (Gwinnett County, GA)', 'Pleasant Hill (Union County, GA)']);
  });
});

describe('searchPlace', () => {
  it('looks up a street address with the Census: the app straight, the web through the club API', async () => {
    const census = [{ matchedAddress: '100 CHERRY ST, MACON, GA, 31201', x: -83.62, y: 32.83 }];
    const app = placeSearchFetch({ census });
    const found = await searchPlace('100 Cherry St, Macon, GA', {
      surface: 'app',
      fetch: app.fetch,
    });
    expect(found).toEqual({
      status: 'results',
      results: [
        expect.objectContaining({
          kind: 'address',
          name: '100 Cherry St, Macon, GA, 31201',
          center: { lat: 32.83, lon: -83.62 },
        }),
      ],
    });
    expect(app.calls).toHaveLength(1);
    expect(app.calls[0]).toMatch(
      /^https:\/\/geocoding\.geo\.census\.gov\/geocoder\/locations\/onelineaddress\?/,
    );
    // The Census geocoder sends no CORS headers: the web never asks it, but the club API's
    // geocode route (the same Census answer, as {label, lat, lon}), and finds the same place.
    const web = placeSearchFetch({ census });
    const asked: string[] = [];
    const viaClubApi = await searchPlace(' 100 Cherry St, Macon, GA ', {
      surface: 'web',
      fetch: web.fetch,
      geocode: async (address) => {
        asked.push(address);
        return census.map((m) => ({ label: m.matchedAddress, lat: m.y, lon: m.x }));
      },
    });
    expect(viaClubApi).toEqual(found);
    expect(asked).toEqual(['100 Cherry St, Macon, GA']);
    expect(web.calls).toEqual([]);
    expect(placeSearchOrigins('web')).toEqual(['https://carto.nationalmap.gov']);
    expect(placeSearchOrigins('app')).toEqual([
      'https://geocoding.geo.census.gov',
      'https://carto.nationalmap.gov',
    ]);
  });
});

describe('searchPlace', () => {
  it('says when the club API finds no address, has no signal, is slow, or fails', async () => {
    const web = (geocode: PlaceSearchOptions['geocode'], timeoutMs?: number) =>
      searchPlace('2101 6th St Tuscaloosa', {
        surface: 'web',
        fetch: placeSearchFetch({}).fetch,
        ...(geocode ? { geocode } : {}),
        ...(timeoutMs ? { timeoutMs } : {}),
      });
    const none = await web(async () => []);
    expect(none).toEqual({ status: 'none' });
    // An address not found says how to write one, never that the web cannot look it up.
    expect(placeSearchMessage(none, ' 2101 6th St Tuscaloosa ')).toBe(
      PLACE_SEARCH_WORDS.noAddress('2101 6th St Tuscaloosa'),
    );
    expect(PLACE_SEARCH_WORDS.noAddress('x')).toContain('town and state');
    const network = new ClubApiRequestError('network', 0);
    expect(await web(() => Promise.reject(network))).toEqual({ status: 'offline' });
    expect(await web(() => new Promise(() => undefined), 5)).toEqual({ status: 'offline' });
    const refused = new ClubApiRequestError('forbidden', 403);
    expect(await web(() => Promise.reject(refused))).toEqual({ status: 'error' });
    expect(await web(undefined)).toEqual({ status: 'error' });
  });

  it('says when nothing was found', async () => {
    const { fetch } = placeSearchFetch({});
    const outcome = await searchPlace('Zzqxv', { surface: 'app', fetch });
    expect(outcome).toEqual({ status: 'none' });
    expect(placeSearchMessage(outcome, ' Zzqxv ')).toBe(PLACE_SEARCH_WORDS.none('Zzqxv'));
    expect(await searchPlace('M', { surface: 'app', fetch })).toEqual({ status: 'none' });
  });
});

describe('searchPlace', () => {
  it('says search needs signal offline, and still reads a typed point', async () => {
    const { fetch, calls } = placeSearchFetch({ offline: true });
    const outcome = await searchPlace('Macon', { surface: 'app', fetch });
    expect(outcome).toEqual({ status: 'offline' });
    expect(placeSearchMessage(outcome, 'Macon')).toBe(
      'Search needs signal. Pan to your land or use your location.',
    );
    // Known offline: nothing is asked at all.
    calls.length = 0;
    expect(await searchPlace('Macon', { surface: 'app', fetch, online: false })).toEqual({
      status: 'offline',
    });
    expect(calls).toEqual([]);
    const point = await searchPlace('32.84, -83.63', { surface: 'app', fetch, online: false });
    expect(point.status === 'results' && point.results[0]!.kind).toBe('coordinates');
  });

  it('says the services are not answering on errors', async () => {
    const { fetch } = placeSearchFetch({ failing: true });
    const outcome = await searchPlace('Macon', { surface: 'web', fetch });
    expect(outcome).toEqual({ status: 'error' });
    expect(placeSearchMessage(outcome, 'Macon')).toBe(PLACE_SEARCH_WORDS.error);
    // An ArcGIS error answered with 200 is an error too; one service answering is enough.
    const arcgisError = async (url: string) =>
      ({
        ok: true,
        status: 200,
        json: async () =>
          url.includes('/geonames/') ? { error: { code: 400 } } : { features: [] },
      }) as Response;
    expect(await searchPlace('Macon', { surface: 'web', fetch: arcgisError })).toEqual({
      status: 'none',
    });
  });

  it('gives up on a service that does not answer in time, as out of reach', async () => {
    const never = (_url: string, init?: { signal?: AbortSignal }) =>
      new Promise<Response>((_, reject) =>
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
      );
    expect(await searchPlace('Macon', { surface: 'web', fetch: never, timeoutMs: 5 })).toEqual({
      status: 'offline',
    });
  });
});
