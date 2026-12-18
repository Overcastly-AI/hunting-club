// Place search: a place's view, a search plate's runner, and ranking.

import { TILE_ZOOM_OFFSET } from '../../tiles/maps';
import {
  newestPlaceSearch,
  PLACE_RESULT_LIMIT,
  PLACE_SEARCH_WORDS,
  PLACE_TILE_ZOOM,
  placeSearchNear,
  placeSearchShown,
  placeView,
  searchPlace,
} from '../placeSearch';
import {
  BIBB_COUNTY as BIBB,
  MACON_GA as MACON,
  MACON_SEARCH,
  placeSearchFetch,
  type PlaceSearchAnswers,
} from '../../testing';

import { shown } from '../../testing/placeSearchFixtures';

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
});

describe('ranking: the place meant, first', () => {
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
});

describe('ranking: the place meant, first', () => {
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
});

describe('ranking: the place meant, first', () => {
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
