// The shared place search (the app's club map editor and the web admin's club maps), against a
// stand-in for the public services: results, nothing found, no signal and errors, and fly-to.
import { TILE_ZOOM_OFFSET } from '../maps';
import {
  looksLikeAddress,
  mixedCase,
  newestPlaceSearch,
  parseCoordinates,
  PLACE_RESULT_LIMIT,
  PLACE_SEARCH_WORDS,
  PLACE_TILE_ZOOM,
  placeSearchMessage,
  placeSearchOrigins,
  placeSearchShown,
  placeView,
  searchPlace,
  splitState,
} from '../placeSearch';
import { placeSearchFetch } from '../testing';

const MACON = { name: 'Macon', state: 'GA', county: 'Bibb', lon: -83.63, lat: 32.84 };
const BIBB = {
  name: 'Bibb',
  state: 'Georgia',
  bounds: [-83.89, 32.66, -83.49, 32.95] as [number, number, number, number],
};

describe('reading what was typed', () => {
  it('reads a point typed in, a street address, and a state on the end', () => {
    expect(parseCoordinates('32.84, -83.63')).toEqual({ lat: 32.84, lon: -83.63 });
    expect(parseCoordinates('32.84 -83.63')).toEqual({ lat: 32.84, lon: -83.63 });
    expect(parseCoordinates('95, 10')).toBeNull();
    expect(parseCoordinates('Macon')).toBeNull();
    expect(looksLikeAddress('100 Cherry St, Macon, GA')).toBe(true);
    expect(looksLikeAddress('Macon, GA')).toBe(false);
    expect(splitState('Macon, GA')).toEqual({ name: 'Macon', state: 'GA' });
    expect(splitState('Bibb County Georgia')).toEqual({ name: 'Bibb County', state: 'GA' });
    expect(splitState('West Virginia')).toEqual({ name: 'West Virginia', state: null });
    expect(splitState('Macon')).toEqual({ name: 'Macon', state: null });
    expect(splitState('Charleston, West Virginia')).toEqual({ name: 'Charleston', state: 'WV' });
    expect(mixedCase('100 CHERRY ST NW, MACON, GA, 31201')).toBe(
      '100 Cherry St NW, Macon, GA, 31201',
    );
  });
});

describe('searchPlace', () => {
  it('finds towns and counties from USGS, towns first unless a county was asked for', async () => {
    const { fetch, calls } = placeSearchFetch({ gnis: [MACON], counties: [{ ...BIBB }] });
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
    // The state narrows both, and what was typed is matched as a name, never as SQL.
    const where = new URL(calls.at(-1)!).searchParams.get('where');
    expect(where).toBe("UPPER(COUNTY_NAME) LIKE 'BIBB%' AND UPPER(STATE_NAME) = 'GEORGIA'");
    await searchPlace("O'Brien%", { surface: 'web', fetch });
    expect(new URL(calls.at(-2)!).searchParams.get('where')).toBe(
      "UPPER(gaz_name) LIKE 'O''BRIEN%'",
    );
  });

  it('shows a place in several counties once, and at most the limit', async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      ...MACON,
      county: `C${i}`,
      state: `S${i}`,
    }));
    const { fetch } = placeSearchFetch({ gnis: [MACON, { ...MACON, county: 'Jones' }, ...many] });
    const outcome = await searchPlace('Macon', { surface: 'app', fetch });
    if (outcome.status !== 'results') throw new Error(outcome.status);
    expect(outcome.results).toHaveLength(PLACE_RESULT_LIMIT);
    expect(outcome.results.filter((r) => r.detail.endsWith('GA'))).toHaveLength(1);
  });

  it('looks up a street address with the Census geocoder in the app only', async () => {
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
    // The Census geocoder sends no CORS headers: the web never asks it, and says where to go.
    const web = placeSearchFetch({ census });
    const none = await searchPlace('100 Cherry St, Macon, GA', {
      surface: 'web',
      fetch: web.fetch,
    });
    expect(none).toEqual({ status: 'none' });
    expect(web.calls).toEqual([]);
    expect(placeSearchMessage(none, '100 Cherry St', 'web')).toBe(PLACE_SEARCH_WORDS.webAddress);
    expect(placeSearchOrigins('web')).toEqual(['https://carto.nationalmap.gov']);
    expect(placeSearchOrigins('app')).toEqual([
      'https://geocoding.geo.census.gov',
      'https://carto.nationalmap.gov',
    ]);
  });

  it('says when nothing was found', async () => {
    const { fetch } = placeSearchFetch({});
    const outcome = await searchPlace('Zzqxv', { surface: 'app', fetch });
    expect(outcome).toEqual({ status: 'none' });
    expect(placeSearchMessage(outcome, ' Zzqxv ', 'app')).toBe(PLACE_SEARCH_WORDS.none('Zzqxv'));
    expect(await searchPlace('M', { surface: 'app', fetch })).toEqual({ status: 'none' });
  });

  it('says search needs signal offline, and still reads a typed point', async () => {
    const { fetch, calls } = placeSearchFetch({ offline: true });
    const outcome = await searchPlace('Macon', { surface: 'app', fetch });
    expect(outcome).toEqual({ status: 'offline' });
    expect(placeSearchMessage(outcome, 'Macon', 'app')).toBe(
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
    expect(placeSearchMessage(outcome, 'Macon', 'web')).toBe(PLACE_SEARCH_WORDS.error);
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

describe('placeView: where the map goes', () => {
  it("fits a county's box, and centres a point at its kind's zoom", () => {
    expect(
      placeView({
        id: 'c',
        kind: 'county',
        name: 'Bibb County',
        detail: 'Georgia',
        center: { lat: 32.8, lon: -83.7 },
        bounds: [...BIBB.bounds],
      }),
    ).toEqual({ kind: 'bounds', bounds: [...BIBB.bounds] });
    const town = placeView({
      id: 'p',
      kind: 'place',
      name: 'Macon',
      detail: 'Bibb County, GA',
      center: { lat: MACON.lat, lon: MACON.lon },
      bounds: null,
    });
    expect(town).toEqual({
      kind: 'center',
      center: { lat: MACON.lat, lon: MACON.lon },
      tileZoom: PLACE_TILE_ZOOM.place,
      mapZoom: PLACE_TILE_ZOOM.place - TILE_ZOOM_OFFSET,
    });
    expect(PLACE_TILE_ZOOM.address).toBeGreaterThan(PLACE_TILE_ZOOM.place);
  });
});

describe('a search plate: the newest answer, and what it shows', () => {
  it('drops an answer overtaken by a newer search, and says what came back', async () => {
    const { fetch } = placeSearchFetch({ gnis: [MACON] });
    const search = newestPlaceSearch({ surface: 'web', fetch });
    const [first, second] = await Promise.all([search('Macon'), search('Macon, GA')]);
    expect(first).toBeNull();
    expect(second).toEqual({
      query: 'Macon, GA',
      outcome: expect.objectContaining({ status: 'results' }),
    });
    expect(placeSearchShown(second, 'web')).toEqual({
      results: [expect.objectContaining({ name: 'Macon' })],
      message: null,
    });
    expect(placeSearchShown(null, 'web')).toEqual({ results: [], message: null });
    expect(placeSearchShown({ query: 'x y', outcome: { status: 'offline' } }, 'app').message).toBe(
      PLACE_SEARCH_WORDS.offline,
    );
  });
});
