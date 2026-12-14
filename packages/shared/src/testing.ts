// Test helpers shared by the app, web and package tests. Not for production code.

import type { Polygon } from './fields';

export * from './testing/placeSearch';

/**
 * The one in-memory club service (memoryClub/), for every test of the app, the web and the
 * packages; the app and the web adapt it thinly (jest mocks, a slow network).
 */
export {
  createMemoryClubApi,
  fakeIdToken,
  type MemoryClubApiOptions,
  type MemoryClubData,
} from './memoryClub';

/**
 * A square of corners about a quarter mile on a side at 40° N (some 30 acres), clockwise from
 * the north-west, [lon, lat]: a shape every editor test draws.
 */
export const TEST_SQUARE: [lon: number, lat: number][] = [
  [-90.004, 40.004],
  [-90, 40.004],
  [-90, 40],
  [-90.004, 40],
];

/**
 * Names the single-line rule refuses (singleLineText): a line break, a carriage return, a tab, a
 * NUL, an escape (a terminal colour code), a C1 control and the Unicode line separator, each
 * inside the name (an edge one is trimmed away). Every input test of a name uses this one list.
 */
export const NOT_ONE_LINE_NAMES = [
  'North\nRidge',
  'North\rRidge',
  'North\tRidge',
  'North\u0000Ridge',
  'North\u001b[31mRidge',
  'North\u0085Ridge',
  'North\u2028Ridge',
] as const;

/** A closed ring of `corners` (the first repeated last), as GeoJSON stores it. */
const closedRing = (corners: [lon: number, lat: number][]) => [...corners, corners[0]!];

/** A small square in the middle of TEST_SQUARE: a hole in it. */
const TEST_SQUARE_HOLE: [lon: number, lat: number][] = [
  [-90.003, 40.003],
  [-90.001, 40.003],
  [-90.001, 40.001],
  [-90.003, 40.001],
];

/**
 * Shapes of good corners that are not one outline (ONE_OUTLINE, propertyLine.ts), which the club
 * API refuses on create and update: TEST_SQUARE with a hole, TEST_SQUARE and a second square
 * beside it, and one part with a hole. Every input test of a shape's outline uses this one list.
 */
export const NOT_ONE_OUTLINE_SHAPES: readonly Polygon[] = [
  { type: 'Polygon', coordinates: [closedRing(TEST_SQUARE), closedRing(TEST_SQUARE_HOLE)] },
  {
    type: 'MultiPolygon',
    coordinates: [
      [closedRing(TEST_SQUARE)],
      [closedRing(TEST_SQUARE.map(([lon, lat]) => [lon + 0.01, lat]))],
    ],
  },
  { type: 'MultiPolygon', coordinates: [[closedRing(TEST_SQUARE), closedRing(TEST_SQUARE_HOLE)]] },
];

/** The URL a stand-in fetch was asked for, whichever form fetch's first argument took. */
export function fetchedUrl(input: string | URL | Request): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

/**
 * Field names the one deny-list (redaction.ts `isDeniedKey`) drops, in the spellings real code
 * uses: channel keys and PSKs, tokens, secrets, passwords, cookies, signatures, message and body
 * text, email and IP addresses. The server logger's tests and the app's crash scrubber's tests
 * both prove every one is dropped.
 */
export const DENIED_KEYS = [
  'psk',
  'channelKey',
  'channel_key',
  'CHANNEL-KEY',
  'key',
  'apiKey',
  'privateKey',
  'secret',
  'clientSecret',
  'webhookSecret',
  'token',
  'accessToken',
  'id_token',
  'Authorization',
  'password',
  'newPassword',
  'passphrase',
  'credential',
  'salt',
  'cookie',
  'Set-Cookie',
  'signature',
  'stripe-signature',
  'message',
  'Message',
  'messages',
  'body',
  'rawBody',
  'text',
  'content',
  'email',
  'Email',
  'userEmail',
  'ip',
  'sourceIp',
  'IP_ADDRESS',
  'x-forwarded-for',
] as const;

/** Field names the deny-list keeps (logs and crash reports need them to be read at all). */
export const KEPT_KEYS = [
  'msg',
  'route',
  'status',
  'method',
  'eventId',
  'type',
  'outcome',
  'user',
  'club',
] as const;
