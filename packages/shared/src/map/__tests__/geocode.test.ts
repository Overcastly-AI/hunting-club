// The street address lookup's one definition (geocode.ts): what the club API's geocode route
// takes, the Census URL it and the app ask, and what is kept of the Census's answer.
import {
  CENSUS_GEOCODER,
  censusGeocodeUrl,
  censusMatches,
  GEOCODE,
  GeocodeQuerySchema,
} from '../geocode';

describe('geocode', () => {
  it('takes a trimmed street address up to its length limit, and nothing else', () => {
    expect(GeocodeQuerySchema.parse('  2101 6th St Tuscaloosa ')).toBe('2101 6th St Tuscaloosa');
    expect(GeocodeQuerySchema.safeParse('Tuscaloosa, AL').success).toBe(false);
    expect(GeocodeQuerySchema.safeParse('').success).toBe(false);
    const long = `1 ${'a'.repeat(GEOCODE.maxLength)}`;
    expect(GeocodeQuerySchema.safeParse(long).success).toBe(false);
    expect(GeocodeQuerySchema.safeParse(long.slice(0, GEOCODE.maxLength)).success).toBe(true);
  });

  it('asks the Census one-line address service for JSON on the current benchmark', () => {
    const url = new URL(censusGeocodeUrl(' 2101 6th St Tuscaloosa '));
    expect(`${url.origin}${url.pathname}`).toBe(CENSUS_GEOCODER);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      address: '2101 6th St Tuscaloosa',
      benchmark: 'Public_AR_Current',
      format: 'json',
    });
  });

  it("keeps only each match's address and point, and drops one without a point", () => {
    const body = {
      result: {
        addressMatches: [
          {
            matchedAddress: '2101 6TH ST, TUSCALOOSA, AL, 35401',
            coordinates: { x: -87.563911425091, y: 33.209931762358 },
            tigerLine: { side: 'L', tigerLineId: '82147799' },
            addressComponents: { zip: '35401' },
          },
          { matchedAddress: 'NO POINT', coordinates: {} },
        ],
      },
    };
    expect(censusMatches(body)).toEqual([
      { label: '2101 6TH ST, TUSCALOOSA, AL, 35401', lat: 33.209931762358, lon: -87.563911425091 },
    ]);
    expect(censusMatches({ result: { addressMatches: [] } })).toEqual([]);
    expect(censusMatches(null)).toEqual([]);
    expect(censusMatches({ errors: ['bad'] })).toEqual([]);
  });
});
