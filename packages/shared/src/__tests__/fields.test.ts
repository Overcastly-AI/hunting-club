import { idSchema, polygonSchema, userIdSchema } from '../fields';
import { REQUEST_BODY_MAX_BYTES, SHAPE_LIMITS } from '../limits';

it('accepts real Cognito subs, including ones without RFC 9562 variant bits', () => {
  // A dev pool sub whose 4th group starts with "f" (failed z.uuid(); seed:dev, Request #9).
  expect(userIdSchema.safeParse('64d824c8-a0d1-70a9-fdfc-1f8138e91b49').success).toBe(true);
  expect(userIdSchema.safeParse('2b6f1c3e-9a4d-4e8b-8f0a-1c2d3e4f5a6b').success).toBe(true);
});

it('still rejects anything that is not 8-4-4-4-12 hex', () => {
  for (const bad of [
    '',
    'user-1',
    '64d824c8a0d170a9fdfc1f8138e91b49',
    '64d824c8-a0d1-70a9-fdfc-1f8138e91b4z',
  ]) {
    expect(userIdSchema.safeParse(bad).success).toBe(false);
  }
});

it('keeps our own ids as RFC UUIDs', () => {
  expect(idSchema.safeParse(crypto.randomUUID()).success).toBe(true);
});

const ring = (west: number, south: number): [number, number][] => [
  [west, south],
  [west + 0.01, south],
  [west + 0.01, south + 0.01],
  [west, south],
];

const ok = (value: unknown) => polygonSchema.safeParse(value).success;

describe('polygonSchema (property lines and zones)', () => {
  it('takes a Polygon with holes and a MultiPolygon of [lon, lat] positions', () => {
    expect(ok({ type: 'Polygon', coordinates: [ring(-90, 40), ring(-89.995, 40.001)] })).toBe(true);
    expect(ok({ type: 'MultiPolygon', coordinates: [[ring(-90, 40)], [ring(-89, 41)]] })).toBe(
      true,
    );
  });

  it('is strict: no other keys, no other types, exactly [lon, lat] numbers', () => {
    const line = ring(-90, 40);
    expect(ok({ type: 'Polygon', coordinates: [line], extra: 'x'.repeat(10) })).toBe(false);
    expect(ok({ type: 'Point', coordinates: [-90, 40] })).toBe(false);
    expect(ok({ type: 'Polygon', coordinates: [[...line.slice(0, 3), [-90, 40, 12]]] })).toBe(
      false,
    );
    expect(ok({ type: 'Polygon', coordinates: [[...line.slice(0, 3), ['-90', '40']]] })).toBe(
      false,
    );
    expect(ok({ type: 'Polygon', coordinates: [[{ lon: -90, lat: 40 }]] })).toBe(false);
  });
});

describe('polygonSchema (property lines and zones)', () => {
  it('range-checks every position, holes and other parts included', () => {
    const outer = ring(-90, 40);
    expect(
      ok({
        type: 'Polygon',
        coordinates: [
          outer,
          [
            [-90, 40],
            [-90, 95],
            [-89, 40],
          ],
        ],
      }),
    ).toBe(false);
    expect(
      ok({
        type: 'MultiPolygon',
        coordinates: [
          [outer],
          [
            [
              [200, 40],
              [-89, 40],
            ],
          ],
        ],
      }),
    ).toBe(false);
  });
});

describe('polygonSchema (property lines and zones)', () => {
  it('caps rings, corners per ring, parts and corners in all', () => {
    const square = ring(-90, 40);
    const rings = (n: number) => Array.from({ length: n }, () => square);
    expect(ok({ type: 'Polygon', coordinates: rings(SHAPE_LIMITS.rings) })).toBe(true);
    expect(ok({ type: 'Polygon', coordinates: rings(SHAPE_LIMITS.rings + 1) })).toBe(false);
    const parts = (n: number) => Array.from({ length: n }, () => [square]);
    expect(ok({ type: 'MultiPolygon', coordinates: parts(SHAPE_LIMITS.parts) })).toBe(true);
    expect(ok({ type: 'MultiPolygon', coordinates: parts(SHAPE_LIMITS.parts + 1) })).toBe(false);
    const long = (n: number): [number, number][] =>
      Array.from({ length: n }, (_, i) => [-90 + i * 1e-5, 40]);
    expect(ok({ type: 'Polygon', coordinates: [long(SHAPE_LIMITS.ringCorners + 1)] })).toBe(true);
    expect(ok({ type: 'Polygon', coordinates: [long(SHAPE_LIMITS.ringCorners + 2)] })).toBe(false);
    // Every ring within its cap, but too many corners in all.
    const full = long(SHAPE_LIMITS.ringCorners + 1);
    const over = Math.ceil(SHAPE_LIMITS.positions / full.length) + 1;
    expect(over).toBeLessThanOrEqual(SHAPE_LIMITS.rings);
    expect(ok({ type: 'Polygon', coordinates: Array.from({ length: over }, () => full) })).toBe(
      false,
    );
  });

  it('keeps the largest accepted shape far under the 400 KB DynamoDB item and the body cap', () => {
    // Worst case: every position at the cap, each coordinate with full double precision.
    const position: [number, number] = [-179.12345678901234, -89.12345678901234];
    const perRing = Math.min(SHAPE_LIMITS.ringCorners + 1, SHAPE_LIMITS.positions);
    const ringCount = Math.floor(SHAPE_LIMITS.positions / perRing);
    const biggest = {
      type: 'Polygon',
      coordinates: Array.from({ length: ringCount }, () => Array(perRing).fill(position)),
    };
    expect(ok(biggest)).toBe(true);
    const bytes = JSON.stringify(biggest).length;
    expect(bytes).toBeLessThan(REQUEST_BODY_MAX_BYTES / 2);
    expect(REQUEST_BODY_MAX_BYTES).toBeLessThan(400 * 1024);
  });
});
