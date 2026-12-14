// Club API end to end on DynamoDB Local: street address search.
import { GEOCODE, isFinalClubApiError } from '@huntclub/shared';
import type { GeocodeFetch } from '../geocode';
import type { Handler } from '../http';
import { urlEvent } from '../testing/requests';
import { TEST_STRIPE_PRICES } from '../testing/stripe';
import { makeApi, oak, pine, pool, useClubApiWorld, w } from '../testing/clubApiWorld';

useClubApiWorld();

const ADDRESS = '2101 6th St Tuscaloosa';

const MATCH = { label: '2101 6TH ST, TUSCALOOSA, AL, 35401', lat: 33.2099, lon: -87.5639 };

const census = jest.fn<ReturnType<GeocodeFetch>, Parameters<GeocodeFetch>>(async () => ({
  ok: true,
  json: async () => ({
    result: {
      addressMatches: [
        {
          matchedAddress: MATCH.label,
          coordinates: { x: MATCH.lon, y: MATCH.lat },
          tigerLine: { side: 'L', tigerLineId: '82147799' },
        },
      ],
    },
  }),
}));

let geocodeApi: Handler;

beforeAll(() => {
  geocodeApi = makeApi(TEST_STRIPE_PRICES, { fetch: census });
});

beforeEach(() => census.mockClear());

const search = async (as: string | undefined, clubId: string, q: string | undefined) => {
  const res = await geocodeApi(
    urlEvent('GET', `/clubs/${clubId}/geocode`, {
      ...(q === undefined ? {} : { query: { [GEOCODE.queryParam]: q } }),
      headers: as ? { authorization: `Bearer ${pool.accessToken(w.user(as))}` } : {},
    }),
  );
  return { status: res.statusCode, headers: res.headers, body: JSON.parse(res.body) };
};

describe('street address search (geocode)', () => {
  it("answers a club member with only each match's label and point, cached privately", async () => {
    for (const as of ['ada', 'max', 'gus']) {
      const res = await search(as, oak(), ` ${ADDRESS} `);
      expect(res).toEqual({
        status: 200,
        headers: {
          'content-type': 'application/json',
          'cache-control': `private, max-age=${GEOCODE.cacheSeconds}`,
          vary: 'authorization',
        },
        body: { results: [MATCH] },
      });
    }
    const url = new URL(census.mock.calls[0]![0]);
    expect(url.origin).toBe('https://geocoding.geo.census.gov');
    expect(url.searchParams.get('address')).toBe(ADDRESS);
    expect(census.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal);
  });

  it('refuses no token, an expired guest and an outsider before asking the Census', async () => {
    expect((await search(undefined, oak(), ADDRESS)).status).toBe(401);
    expect((await search('eve', oak(), ADDRESS)).status).toBe(403);
    expect((await search('nora', oak(), ADDRESS)).status).toBe(403);
    expect((await search('max', w.club('Pine Hollow'), ADDRESS)).status).toBe(403);
    expect(census).not.toHaveBeenCalled();
  });

  it('refuses a missing, overlong or not-an-address query with 400, unasked', async () => {
    for (const q of [undefined, '', 'Tuscaloosa, AL', `1 ${'a'.repeat(GEOCODE.maxLength)}`]) {
      const res = await search('max', oak(), q);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('invalid');
    }
    expect(census).not.toHaveBeenCalled();
  });
});

describe('street address search (geocode)', () => {
  // Security audit 2026-12-13: each account's searches are limited, so a member's token can't
  // turn the route into an open proxy to the Census.
  it(`limits an account to ${GEOCODE.rateLimit.max} searches a window (429), unasked past it`, async () => {
    const { max, windowMs } = GEOCODE.rateLimit;
    // Pat has not searched yet (the test clock stands still, so this is all one window).
    for (let i = 0; i < max; i++) expect((await search('pat', pine(), ADDRESS)).status).toBe(200);
    census.mockClear();
    const over = await search('pat', pine(), ADDRESS);
    expect(over).toMatchObject({ status: 429, body: { error: { code: 'rate_limited' } } });
    expect(isFinalClubApiError(over.body.error.code)).toBe(false);
    expect(census).not.toHaveBeenCalled();
    // Each account its own: another member still searches; the next window lets pat again.
    expect((await search('max', oak(), ADDRESS)).status).toBe(200);
    w.clock.advance(windowMs);
    try {
      expect((await search('pat', pine(), ADDRESS)).status).toBe(200);
    } finally {
      w.clock.advance(-windowMs);
    }
  });

  it('answers 502 upstream when the Census fails, and never logs the address', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    census.mockImplementationOnce(async () => ({ ok: false, json: async () => ({}) }));
    const failed = await search('max', oak(), ADDRESS);
    expect(failed.status).toBe(502);
    expect(failed.body.error.code).toBe('upstream');
    expect(failed.headers['cache-control']).toBeUndefined();
    census.mockImplementationOnce(async () => {
      throw new TypeError('fetch failed');
    });
    expect((await search('max', oak(), ADDRESS)).status).toBe(502);
    const logged = log.mock.calls.flat().join('\n');
    expect(logged).toContain('/clubs/:clubId/geocode');
    expect(logged).not.toMatch(/2101|6th|Tuscaloosa/i);
  });
});
