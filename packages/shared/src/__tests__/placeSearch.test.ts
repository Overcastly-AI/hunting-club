// The shared place search (the app's club map editor and the web admin's club maps), against a
// stand-in for the public services: results, nothing found, no signal and errors, and fly-to.
import { ClubApiRequestError } from '../apiClient';
import { looksLikeAddress } from '../geocode';
import { TILE_ZOOM_OFFSET } from '../maps';
import {
  mixedCase,
  newestPlaceSearch,
  parseCoordinates,
  PLACE_RESULT_LIMIT,
  PLACE_SEARCH_WORDS,
  PLACE_TILE_ZOOM,
  placeSearchMessage,
  placeSearchNear,
  placeSearchOrigins,
  placeSearchShown,
  placeView,
  searchPlace,
  splitState,
  type PlaceSearchOptions,
} from '../placeSearch';
import {
  BIBB_COUNTY as BIBB,
  MACON_GA as MACON,
  MACON_SEARCH,
  placeSearchFetch,
  type PlaceSearchAnswers,
} from '../testing';

/** The `where` a search asked one service (by its URL path) with. */
const whereOf = (calls: readonly string[], path: string) =>
  new URL(calls.filter((url) => url.includes(path)).at(-1)!).searchParams.get('where');

/** The rows a search shows, as "name (detail)", from the services answering `answers`. */
async function shown(
  query: string,
  answers: PlaceSearchAnswers,
  options?: Partial<PlaceSearchOptions>,
) {
  const { fetch } = placeSearchFetch(answers);
  const outcome = await searchPlace(query, { surface: 'web', fetch, ...options });
  if (outcome.status !== 'results') throw new Error(outcome.status);
  return outcome.results.map((r) => `${r.name} (${r.detail})`);
}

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
    expect(placeSearchShown(second)).toEqual({
      results: [expect.objectContaining({ name: 'Macon' })],
      message: null,
    });
    expect(placeSearchShown(null)).toEqual({ results: [], message: null });
    expect(placeSearchShown({ query: 'x y', outcome: { status: 'offline' } }).message).toBe(
      PLACE_SEARCH_WORDS.offline,
    );
  });
});

describe('ranking: the place meant, first', () => {
  it('puts Macon, GA, first for "Macon": the city, once, before the hamlets and counties', async () => {
    const rows = await shown('Macon', MACON_SEARCH);
    expect(rows).toEqual([
      // Incorporated towns by their people (govunits), each shown once as GNIS names it.
      'Macon (Bibb County, GA)',
      'Macon (Macon County, MO)',
      'Macon (Noxubee County, MS)',
      'Macon (Macon County, IL)',
      'Macon (Warren County, NC)',
      // Then the other places called Macon, A–Z.
      'Macon (Brown County, OH)',
      'Macon (Calhoun County, AL)',
      'Macon (Camas County, ID)',
    ]);
    expect(rows).toHaveLength(PLACE_RESULT_LIMIT);
    // "Macon-Bibb County" is Macon, GA: never a second row.
    expect(rows.join()).not.toContain('Macon-Bibb');
  });

  it('puts the nearest first when your location or the map is known', async () => {
    // A hunter in Hart County, Kentucky: the hamlet down the road beats the city in Georgia.
    const kentucky = { lat: 37.29, lon: -85.9 };
    expect((await shown('Macon', MACON_SEARCH, { near: kentucky }))[0]).toBe(
      'Macon (Hart County, KY)',
    );
    const missouri = { lat: 39.9, lon: -92.4 };
    expect((await shown('Macon', MACON_SEARCH, { near: missouri })).slice(0, 2)).toEqual([
      'Macon (Macon County, MO)',
      'Macon (Macon County, IL)',
    ]);
    // Among the counties too, once the places are listed.
    const counties = await shown(
      'Macon County',
      { counties: MACON_SEARCH.counties },
      {
        near: missouri,
      },
    );
    expect(counties[0]).toBe('Macon County (Missouri)');
  });

  it('puts exact names first, then names that start so, then names that hold it', async () => {
    const at = { state: 'GA', county: 'Bibb', lon: -83.6, lat: 32.8 };
    expect(
      await shown('Hill', {
        gnis: [
          { ...at, id: 1, name: 'Pleasant Hill' },
          { ...at, id: 2, name: 'Hillsboro' },
          { ...at, id: 3, name: 'Hill' },
        ],
      }),
    ).toEqual([
      'Hill (Bibb County, GA)',
      'Hillsboro (Bibb County, GA)',
      'Pleasant Hill (Bibb County, GA)',
    ]);
    // Macon Lake and Macons Corner come after every exact Macon, counties included.
    const all = await shown('Macon', {
      gnis: MACON_SEARCH.gnis.slice(-3),
      counties: MACON_SEARCH.counties.slice(0, 2),
    });
    expect(all).toEqual([
      'Macon (Calhoun County, AL)',
      'Macon County (Alabama)',
      'Macon County (Missouri)',
      'Macon Lake (Chicot County, AR)',
      'Macons Corner (Virginia Beach, VA)',
    ]);
  });

  it('puts towns before counties before states, and counties first when a county was asked for', async () => {
    const washington = {
      gnis: [{ id: 1, name: 'Washington', state: 'GA', county: 'Wilkes', lon: -82.74, lat: 33.74 }],
      counties: [
        { name: 'Washington', state: 'Georgia', bounds: [-83.07, 32.84, -82.66, 33.22] as const },
      ],
      states: [{ name: 'Washington', bounds: [-124.85, 45.54, -116.92, 49.0] as const }],
    } satisfies PlaceSearchAnswers;
    expect(await shown('Washington', washington)).toEqual([
      'Washington (Wilkes County, GA)',
      'Washington County (Georgia)',
      'Washington (State)',
    ]);
    expect(await shown('Washington County', washington)).toEqual([
      'Washington County (Georgia)',
      'Washington (Wilkes County, GA)',
      'Washington (State)',
    ]);
    // A state fills the map, as a county does.
    const { fetch } = placeSearchFetch(washington);
    const outcome = await searchPlace('Washington', { surface: 'app', fetch });
    const state = outcome.status === 'results' ? outcome.results.at(-1)! : null;
    expect(state && placeView(state)).toEqual({
      kind: 'bounds',
      bounds: [-124.85, 45.54, -116.92, 49.0],
    });
  });

  it('ranks from your fix, else the map, never from a map still asking for your land', () => {
    const you = { lat: 37.29, lon: -85.9 };
    const map = { lat: 32.84, lon: -83.63 };
    expect(placeSearchNear(you, map, 'search')).toBe(you);
    expect(placeSearchNear(null, map, 'search')).toBe(map);
    expect(placeSearchNear(you, map, 'findLand')).toBe(you);
    expect(placeSearchNear(null, map, 'findLand')).toBeNull();
    expect(placeSearchNear(undefined, undefined, 'search')).toBeNull();
  });

  it("a search plate's runner ranks from where its map is as each search is asked", async () => {
    const { fetch } = placeSearchFetch(MACON_SEARCH);
    const search = newestPlaceSearch({ surface: 'web', fetch });
    const near = await search('Macon', { lat: 37.29, lon: -85.9 });
    expect(near?.outcome.status === 'results' && near.outcome.results[0]!.detail).toBe(
      'Hart County, KY',
    );
    const anywhere = await search('Macon');
    expect(anywhere?.outcome.status === 'results' && anywhere.outcome.results[0]!.detail).toBe(
      'Bibb County, GA',
    );
  });
});
