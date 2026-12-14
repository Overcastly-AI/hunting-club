// Place search's town, county and state searches (placeSearch.ts), from USGS National Boundaries.

import { US_STATES } from './usStates';

import {
  type Candidate,
  type Fetch,
  arcgisQuery,
  boxCenter,
  featuresOf,
  fieldOf,
  getJson,
  ringsBox,
  text,
} from './placeSources';
import {
  PLACE_RESULT_LIMIT,
  type PlaceResult,
  STATE_CODES,
  USGS_COUNTIES,
  USGS_STATES,
  USGS_TOWNS,
  countyName,
  likeName,
  splitState,
} from './placeSearchWords';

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
export async function searchTowns(fetcher: Fetch, query: string, timeoutMs: number) {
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

export async function searchCounties(fetcher: Fetch, query: string, timeoutMs: number) {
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
export async function searchStates(fetcher: Fetch, query: string, timeoutMs: number) {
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
