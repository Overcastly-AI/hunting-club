// The club API's request bodies, unit tested over fake club data: refused at the boundary, in the rule's words, never echoed or logged.
import {
  API_PATHS,
  apiPath,
  DATE_PROBLEMS,
  DAY_MS,
  GUEST_PASS_DAYS_MAX,
  memberAccessUpdateSchemaAt,
  ONE_OUTLINE,
  PropertyUpdateSchema,
  TEXT_PROBLEMS,
} from '@huntclub/shared';
import { NOT_ONE_LINE_NAMES, NOT_ONE_OUTLINE_SHAPES } from '@huntclub/shared/testing';
import { type ClubData, validate } from '@huntclub/club-data';
import { createClubApi } from '../clubApi';
import { urlEvent } from '../testing/requests';
import { unitDeps } from '../testing/deps';

/** Each test's quieted console.log: the API logs the route and status of every request. */
let log: jest.SpyInstance;
beforeEach(() => {
  log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => log.mockRestore());

/** The club API over `data` (no database), with any token accepted and no Stripe. */
const unitApi = (data: ClubData) => createClubApi(unitDeps(data));

describe('club API request validation (before any club data is read)', () => {
  // Never reached: every request below is refused first.
  const api = unitApi({} as ClubData);
  const post = async (rawBody: string) => {
    const res = await api(
      urlEvent('POST', API_PATHS.clubs, { rawBody, headers: { authorization: 'Bearer t' } }),
    );
    return { status: res.statusCode, body: JSON.parse(res.body) as { error: unknown } };
  };
  const club = { club: { name: 'Oak Ridge' }, admin: { displayName: 'Ada', initials: 'AD' } };

  it('refuses a body that is not JSON with 400 invalid, not 500', async () => {
    expect(await post('{nope')).toEqual({
      status: 400,
      body: { error: { code: 'invalid', message: 'body is not JSON' } },
    });
  });

  it('names the field it refuses, and never echoes an unknown one', async () => {
    const sent = '<script>alert(1)</script>';
    const extra = await post(JSON.stringify({ ...club, [sent]: true }));
    expect(extra).toEqual({
      status: 400,
      body: { error: { code: 'invalid', message: 'unknown field' } },
    });
    const long = await post(JSON.stringify({ ...club, club: { name: 'x'.repeat(81) } }));
    expect(long).toMatchObject({ status: 400, body: { error: { code: 'invalid' } } });
    // The log line has the route and status only, never the body.
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/script|Oak Ridge/);
    expect(JSON.stringify(long.body)).toMatch(/"message":"club\.name: /);
  });

  it('refuses a club name with a line break or control character in the rule’s words', async () => {
    for (const name of NOT_ONE_LINE_NAMES) {
      expect(await post(JSON.stringify({ ...club, club: { name } }))).toEqual({
        status: 400,
        body: { error: { code: 'invalid', message: TEXT_PROBLEMS.singleLine } },
      });
    }
  });
});

describe('club data refusals of shapes and guest passes (400, in the rule’s words)', () => {
  const now = new Date('2026-12-11T12:00:00.000Z');
  const id = '00000000-0000-4000-8000-000000000001';
  // club-data's own validate with the shared input schemas, as its repository runs them.
  const data = {
    updateProperty: async (_a: unknown, _c: string, _p: string, input: unknown) =>
      validate(PropertyUpdateSchema, input),
    setMemberAccess: async (_a: unknown, _c: string, _u: string, input: unknown) =>
      validate(memberAccessUpdateSchemaAt(now), input),
  } as unknown as ClubData;
  const api = unitApi(data);
  const send = async (method: 'PATCH' | 'PUT', path: string, body: unknown) => {
    const res = await api(
      urlEvent(method, path, {
        rawBody: JSON.stringify(body),
        headers: { authorization: 'Bearer t' },
      }),
    );
    return { status: res.statusCode, body: JSON.parse(res.body) as unknown };
  };
  const refused = (message: string) => ({
    status: 400,
    body: { error: { code: 'invalid', message } },
  });

  it('refuses a hole or a second part, never echoing or logging the coordinates', async () => {
    const path = API_PATHS.property.replace(':clubId', id).replace(':id', id);
    for (const boundary of NOT_ONE_OUTLINE_SHAPES) {
      expect(await send('PATCH', path, { boundary })).toEqual(refused(ONE_OUTLINE.problem));
    }
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/-90\.00/);
  });

  it('refuses a guest pass ending more than a year ahead', async () => {
    const path = API_PATHS.memberAccess.replace(':clubId', id).replace(':userId', id);
    const expiresAt = new Date(now.getTime() + (GUEST_PASS_DAYS_MAX + 1) * DAY_MS).toISOString();
    expect(await send('PUT', path, { role: 'guest', expiresAt })).toEqual(
      refused(DATE_PROBLEMS.guestPassTooLong),
    );
  });
});

describe('club API bodies are parsed at the boundary (never reaching club data)', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const reached = jest.fn();
  // Every club-data operation is this spy: any call means a body got past the boundary.
  const api = unitApi(new Proxy({}, { get: () => reached }) as ClubData);
  const club = { clubId: id };
  const item = { clubId: id, id };
  const member = { clubId: id, userId: id };
  const routes: [method: string, path: string][] = [
    ['POST', apiPath(API_PATHS.clubs)],
    ['PATCH', apiPath(API_PATHS.club, club)],
    ['PATCH', apiPath(API_PATHS.member, member)],
    ['PUT', apiPath(API_PATHS.memberAccess, member)],
    ['POST', apiPath(API_PATHS.invites, club)],
    ['POST', apiPath(API_PATHS.redeemInvite)],
    ...[
      [API_PATHS.properties, API_PATHS.property],
      [API_PATHS.stands, API_PATHS.stand],
      [API_PATHS.zones, API_PATHS.zone],
      [API_PATHS.oldAppZones, API_PATHS.oldAppZone],
      [API_PATHS.harvests, API_PATHS.harvest],
    ].flatMap(([collection, one]): [string, string][] => [
      ['POST', apiPath(collection!, club)],
      ['PATCH', apiPath(one!, item)],
    ]),
    ['POST', apiPath(API_PATHS.mapPacks, club)],
    ['PUT', apiPath(API_PATHS.secret, club)],
    ['POST', apiPath(API_PATHS.checkout, club)],
  ];

  it.each(routes)(
    '%s %s refuses a malformed body with 400, naming no sent value',
    async (method, path) => {
      const sent = 'sent<script>';
      const res = await api(
        urlEvent(method, path, { body: [sent], headers: { authorization: 'Bearer t' } }),
      );
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body)).toEqual({
        error: { code: 'invalid', message: expect.any(String) },
      });
      expect(res.body + JSON.stringify(log.mock.calls)).not.toContain('script');
      expect(reached).not.toHaveBeenCalled();
    },
  );
});
