// The county and state searches (placeBoundaries.ts) against the stand-in govunits layers: one
// query per layer with its rough outline, and each area fitted to its box and named.
import { searchCounties, searchStates } from '../placeBoundaries';
import { PLACE_RESULT_LIMIT } from '../placeSearchWords';
import type { Bounds } from '../../tiles/tileMath';
import { BIBB_COUNTY as BIBB, placeSearchFetch } from '../../testing';

const GEORGIA = { name: 'Georgia', bounds: [-85.61, 30.36, -80.84, 35.0] as Bounds };
const center = ([w, s, e, n]: Bounds) => ({ lon: (w + e) / 2, lat: (s + n) / 2 });
const paramsOf = (url: string) => Object.fromEntries(new URL(url).searchParams);

describe('searchCounties', () => {
  it('asks for counties by name and state, outlined to about a kilometre', async () => {
    const { fetch, calls } = placeSearchFetch({ counties: [BIBB] });
    const [found] = await searchCounties(fetch, 'Bibb County, GA', 1000);
    expect(paramsOf(calls[0]!)).toMatchObject({
      where: "UPPER(COUNTY_NAME) LIKE 'BIBB%' AND UPPER(STATE_NAME) = 'GEORGIA'",
      returnGeometry: 'true',
      maxAllowableOffset: '0.01',
      geometryPrecision: '3',
      orderByFields: 'COUNTY_NAME',
      resultRecordCount: String(PLACE_RESULT_LIMIT),
    });
    expect(found).toEqual({
      result: {
        id: 'county:0',
        kind: 'county',
        name: 'Bibb County',
        detail: 'Georgia',
        center: center(BIBB.bounds),
        bounds: BIBB.bounds,
      },
      population: BIBB.population,
      alias: null,
      state: 'GA',
    });
  });
});

describe('searchStates', () => {
  it('asks for states by name, outlined to about 5 km', async () => {
    const { fetch, calls } = placeSearchFetch({ states: [GEORGIA] });
    const [found] = await searchStates(fetch, 'Georgia', 1000);
    expect(paramsOf(calls[0]!)).toMatchObject({
      where: "UPPER(STATE_NAME) LIKE 'GEORGIA%'",
      maxAllowableOffset: '0.05',
      geometryPrecision: '2',
      orderByFields: 'STATE_NAME',
    });
    expect(found).toEqual({
      result: {
        id: 'state:0',
        kind: 'state',
        name: 'Georgia',
        detail: 'State',
        center: center(GEORGIA.bounds),
        bounds: GEORGIA.bounds,
      },
      population: 0,
      alias: null,
      state: 'GA',
    });
  });
});
