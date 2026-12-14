import {
  API_PATHS,
  apiPath,
  CLUB_API_ERRORS,
  DAY_MS,
  GEOCODE,
  GUEST_PASS_DAYS_MAX,
  isFinalClubApiError,
  memberAccessUpdateSchemaAt,
} from '@huntclub/shared';
import { ERROR_STATUS } from '../errors';
import { operatorSubsFromParameter } from '../secrets';
import { geocodeAddress, type GeocodeFetch } from '../geocode';
import { matchRoute, PARAM_SCHEMAS, type Route, routesFor, runRoute } from '../router';

const member = {
  clubId: '00000000-0000-4000-8000-000000000001',
  userId: '64d824c8-a0d1-70a9-fdfc-1f8138e91b49',
};

const routes: Route<null>[] = [
  { method: 'GET', path: '/clubs/:clubId', handle: async () => 'club' },
  { method: 'GET', path: '/plans', handle: async () => 'plans' },
];

const id = '00000000-0000-4000-8000-000000000001';

describe('router', () => {
  it('matches paths and extracts UUID params (trailing slash allowed)', () => {
    expect(matchRoute(routes, 'GET', `/clubs/${id}/`)).toMatchObject({ params: { clubId: id } });
  });

  it('never matches a non-UUID param (no key injection into the table)', () => {
    expect(matchRoute(routes, 'GET', '/clubs/x#MEMBER#y').route).toBeUndefined();
  });

  it('tells a wrong method from an unknown path', () => {
    expect(matchRoute(routes, 'POST', '/plans')).toEqual({ methodNotAllowed: true });
    expect(matchRoute(routes, 'GET', '/nope')).toEqual({ methodNotAllowed: false });
  });

  it('checks each param by its own schema: a Cognito sub without UUID variant bits is a userId', () => {
    const member: Route<null>[] = [
      { method: 'PATCH', path: API_PATHS.member, handle: async () => 'member' },
    ];
    const sub = '64d824c8-a0d1-70a9-fdfc-1f8138e91b49';
    expect(matchRoute(member, 'PATCH', `/clubs/${id}/members/${sub}`)).toMatchObject({
      params: { clubId: id, userId: sub },
    });
    // The club id is still a UUID, and a userId is still 8-4-4-4-12 hex.
    expect(matchRoute(member, 'PATCH', `/clubs/${sub}/members/${sub}`).route).toBeUndefined();
    expect(matchRoute(member, 'PATCH', `/clubs/${id}/members/x#y`).route).toBeUndefined();
  });

  it('has a schema for every param the API paths name', () => {
    const names = Object.values(API_PATHS).flatMap((p) =>
      [...p.matchAll(/:(\w+)/g)].map((m) => m[1]!),
    );
    expect(names.filter((name) => !(name in PARAM_SCHEMAS))).toEqual([]);
  });
});

describe('router', () => {
  it('types params from the path template', async () => {
    const route = routesFor<null>()({
      method: 'DELETE',
      path: API_PATHS.member,
      handle: async (_c, p) => {
        // @ts-expect-error `id` is not a param of /clubs/:clubId/members/:userId
        void p.id;
        return [p.clubId, p.userId];
      },
    });
    const match = matchRoute([route], 'DELETE', apiPath(API_PATHS.member, member));
    expect(match.route && (await runRoute(match.route, null, match.params, undefined))).toEqual([
      member.clubId,
      member.userId,
    ]);
  });

  it('parses the body with the schema, or the factory given the context, before handle', async () => {
    const now = new Date('2026-12-11T12:00:00.000Z');
    const handle = jest.fn(async (_c: { now: Date }, _p: unknown, body: unknown) => body);
    const route = routesFor<{ now: Date }>()({
      method: 'PUT',
      path: API_PATHS.memberAccess,
      body: (c) => memberAccessUpdateSchemaAt(c.now),
      handle,
    });
    const access = { role: 'member' };
    await runRoute(route, { now }, member, access);
    expect(handle.mock.calls[0]?.[2]).toMatchObject(access);
    // A guest pass too long by the context's clock: refused, handle never runs.
    const over = {
      role: 'guest',
      expiresAt: new Date(now.getTime() + (GUEST_PASS_DAYS_MAX + 1) * DAY_MS).toISOString(),
    };
    await expect(runRoute(route, { now }, member, over)).rejects.toMatchObject({ code: 'invalid' });
    expect(handle).toHaveBeenCalledTimes(1);
  });
});

describe('errors', () => {
  it('every API error code has a 4xx/5xx status', () => {
    for (const code of CLUB_API_ERRORS) expect(ERROR_STATUS[code]).toBeGreaterThanOrEqual(400);
  });

  it("is final for the client exactly when it is the caller's 4xx, but a sign-in or a re-read", () => {
    // Sent again later these can pass: a refreshed sign-in, the club map, roster or harvest as it
    // is now, the next rate window, or a Checkout once the club's open one closes. Every other 409 (a seat limit, Zone only waiting for apps, mesh ids used up, a
    // duplicate) is the same answer however often it is sent.
    const retryable = new Set([
      'not_authenticated',
      'map_changed',
      'changed',
      'rate_limited',
      'checkout_open',
    ]);
    for (const code of CLUB_API_ERRORS) {
      const status = ERROR_STATUS[code];
      expect([code, isFinalClubApiError(code)]).toEqual([
        code,
        status < 500 && !retryable.has(code),
      ]);
    }
    // Anything that is not the club API's own answer is never final.
    for (const code of ['network', 'bad_response', 'teapot']) {
      expect(isFinalClubApiError(code)).toBe(false);
    }
  });
});

describe('geocodeAddress', () => {
  afterEach(() => jest.useRealTimers());

  it('gives up on the Census after GEOCODE.upstreamTimeoutMs, as upstream', async () => {
    jest.useFakeTimers();
    let aborted = false;
    const slow: GeocodeFetch = (_url, init) =>
      new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => {
          aborted = true;
          reject(new Error('aborted'));
        });
      });
    const answer = geocodeAddress(slow, '1 Main St');
    const settled = expect(answer).rejects.toMatchObject({ code: 'upstream' });
    jest.advanceTimersByTime(GEOCODE.upstreamTimeoutMs - 1);
    expect(aborted).toBe(false);
    jest.advanceTimersByTime(1);
    await settled;
    expect(aborted).toBe(true);
  });

  it("keeps nothing of an answer that is not the Census's shape", async () => {
    const odd: GeocodeFetch = async () => ({ ok: true, json: async () => ({ result: 'x' }) });
    expect(await geocodeAddress(odd, '1 Main St')).toEqual([]);
  });
});

describe('operatorSubsFromParameter', () => {
  const OWNER = '00000000-0000-4000-8000-0000000000aa';

  it('is nobody when no parameter is named, without reading SSM', async () => {
    const read = jest.fn(async () => OWNER);
    expect((await operatorSubsFromParameter('', read)()).size).toBe(0);
    expect(read).not.toHaveBeenCalled();
  });

  it('reads the named parameter once and caches it', async () => {
    const read = jest.fn(async () => `${OWNER},`);
    const subs = operatorSubsFromParameter('/hunt-club-mesh/dev/operator-subs', read);
    expect([...(await subs())]).toEqual([OWNER]);
    await subs();
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith('/hunt-club-mesh/dev/operator-subs');
  });

  it('fails closed on a read error, logging only its name', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const denied = Object.assign(new Error(`no access for ${OWNER}`), { name: 'AccessDenied' });
    const subs = operatorSubsFromParameter('/p', async () => Promise.reject(denied));
    expect((await subs()).size).toBe(0);
    const logged = log.mock.calls.flat().join('\n');
    expect(logged).toContain('AccessDenied');
    expect(logged).not.toContain(OWNER);
    log.mockRestore();
  });
});
