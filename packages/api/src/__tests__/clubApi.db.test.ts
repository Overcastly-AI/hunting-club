// Club API handler end to end: Function URL event → JWT check → routes → club-data on
// DynamoDB Local. Permission rules themselves are covered in club-data's tests; these
// check the HTTP contract (status codes, error shape, auth, body validation).
import { POLYGON, World, box, expectCode, keyOf } from '@huntclub/club-data/testing';
import { SERVICE } from '@huntclub/club-data';
import {
  API_PATHS,
  APP_FEATURE_LEVEL,
  CHECKOUT_OPEN_MINUTES,
  CLUB_PRICING,
  CLUBS_PER_USER_MAX,
  DATE_PROBLEMS,
  GEOCODE,
  GUEST_PASS_DAYS_MAX,
  HARVEST_CLOCK_SKEW_MS,
  INVITE_DAYS_MAX,
  MINUTE_MS,
  ONE_OUTLINE,
  OPERATOR_PAGING,
  MAP_PACK_PROPERTY,
  mapPackFilesPrefix,
  type MapPack,
  type MapPackRequestResponse,
  type Polygon,
  PROPERTY_PROBLEMS,
  type Property,
  propertyLinePolygon,
  REQUEST_BODY_MAX_BYTES,
  SHAPE_LIMITS,
  SITE_VISITS_REPORT,
  SiteVisitsReportSchema,
  MetricsReportSchema,
  formatMetricsReport,
  TEXT_PROBLEMS,
  ZONE_ONLY_UPDATE_TO_JOIN,
  hasClubFeatures,
  isFinalClubApiError,
  verifyEntitlementToken,
  ZONE_PROBLEMS,
} from '@huntclub/shared';
import { entitlementSigner, testEntitlementSigner } from '@huntclub/shared/entitlement-signer';
import { NOT_ONE_LINE_NAMES, NOT_ONE_OUTLINE_SHAPES } from '@huntclub/shared/testing';
import { generateKeyPairSync } from 'node:crypto';
import { cognitoVerifier } from '../auth';
import { createClubApi, type ClubApiDeps } from '../clubApi';
import type { GeocodeFetch } from '../geocode';
import type { Handler } from '../http';
import { TEST_POOL, TestUserPool } from '../testing/jwt';
import { callApi, urlEvent } from '../testing/requests';
import { fakeStripeApi, TEST_CHECKOUT_CONFIG, TEST_STRIPE_PRICES } from '../testing/stripe';

let w: World;
let api: Handler;
const pool = new TestUserPool();
const startMapPackBuild = jest.fn(async (_build: unknown) => undefined);
let ids = 0;
const fakeStripe = fakeStripeApi();
const { createCheckoutSession, createPortalSession } = fakeStripe;
const PORTAL_RETURN = TEST_CHECKOUT_CONFIG.portalReturnUrl;

const makeApi = (
  prices: Record<string, Record<string, string>>,
  more: Partial<Pick<ClubApiDeps, 'fetch' | 'entitlementSigner'>> = {},
) =>
  createClubApi({
    ...more,
    data: w.data,
    verifier: cognitoVerifier(TEST_POOL, pool.jwks),
    stripe: async () => fakeStripe,
    startMapPackBuild,
    newId: () => `00000000-0000-4000-8000-${(++ids).toString(16).padStart(12, '0')}`,
    checkout: { ...TEST_CHECKOUT_CONFIG, prices },
  });

beforeAll(async () => {
  w = await World.seedTwoClubs();
  api = makeApi(TEST_STRIPE_PRICES);
});
afterAll(() => w.destroy());
beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => undefined));
const pine = () => w.club('Pine Hollow');

const oak = () => w.club('Oak Ridge');
async function call(
  method: string,
  path: string,
  opts: { as?: string; body?: unknown; token?: string; rawBody?: string; via?: Handler } = {},
) {
  const token = opts.token ?? (opts.as ? pool.accessToken(w.user(opts.as)) : undefined);
  return callApi(opts.via ?? api, method, path, { ...opts, token });
}

describe('authentication', () => {
  it('lists plans without a token', async () => {
    const res = await call('GET', '/plans');
    expect(res.status).toBe(200);
    expect(res.body.map((p: { id: string }) => p.id)).toEqual(['club_standard']);
  });

  it('rejects a missing, forged, expired, ID or foreign-client token with 401', async () => {
    const sub = w.user('max');
    const bad = [
      undefined,
      pool.forgedToken(sub),
      pool.accessToken(sub, { exp: Math.floor(Date.now() / 1000) - 60 }),
      pool.accessToken(sub, { token_use: 'id' }),
      pool.accessToken(sub, { client_id: 'someoneelse' }),
      pool.accessToken(sub, { iss: 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_Other' }),
    ];
    for (const token of bad) {
      const res = await call('GET', '/me/clubs', token ? { token } : {});
      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        error: { code: 'not_authenticated', message: expect.any(String) },
      });
    }
  });

  it("maps a valid token's sub to the caller", async () => {
    const res = await call('GET', '/me/clubs', { as: 'max' });
    expect(res.status).toBe(200);
    expect(res.body.map((c: { club: { name: string } }) => c.club.name)).toEqual(['Oak Ridge']);
  });

  it('accepts the web client as well as the app client', async () => {
    const token = pool.accessToken(w.user('max'), { client_id: TEST_POOL.clientIds[1] });
    expect((await call('GET', '/me/clubs', { token })).status).toBe(200);
  });
});

describe('routing and errors', () => {
  it('answers 404 for unknown routes and non-UUID ids', async () => {
    expect((await call('GET', '/nope', { as: 'max' })).status).toBe(404);
    expect((await call('GET', '/clubs/not-a-uuid', { as: 'max' })).status).toBe(404);
    expect((await call('GET', '/clubs/CLUB%23x', { as: 'max' })).status).toBe(404);
  });

  it('answers 405 for a known path with the wrong method', async () => {
    expect((await call('DELETE', '/me/clubs', { as: 'max' })).status).toBe(405);
  });

  it('rejects a body that is not JSON with 400 invalid', async () => {
    const res = await call('PATCH', `/clubs/${oak()}`, { as: 'ada', rawBody: '{nope' });
    expect(res).toMatchObject({ status: 400, body: { error: { code: 'invalid' } } });
  });

  it('names the refused field and never echoes an unknown one', async () => {
    const sent = '<script>' + 'x'.repeat(100);
    const extra = await call('PATCH', `/clubs/${oak()}`, { as: 'ada', body: { [sent]: 1 } });
    expect(extra).toMatchObject({ status: 400, body: { error: { code: 'invalid' } } });
    expect(JSON.stringify(extra.body)).not.toContain('script');
    // Checked before the property is looked up, so any id will do.
    const property = `/clubs/${oak()}/properties/00000000-0000-4000-8000-0000000000ff`;
    const huge = await call('PATCH', property, { as: 'ada', body: { acreage: 1e308 } });
    expect(huge).toMatchObject({ status: 400, body: { error: { code: 'invalid' } } });
    expect(huge.body.error.message).toMatch(/^acreage: /);
  });

  it('routes a member by a Cognito sub without UUID variant bits', async () => {
    const sub = '64d824c8-a0d1-70a9-fdfc-1f8138e91b49';
    await w.data.addMember(SERVICE, oak(), { userId: sub, displayName: 'Cog', initials: 'CG' });
    const member = `/clubs/${oak()}/members/${sub}`;
    const renamed = await call('PATCH', member, { as: 'ada', body: { initials: ' cx ' } });
    // Initials saved as every client normalizes them (the shared schema).
    expect(renamed).toMatchObject({ status: 200, body: { userId: sub, initials: 'CX' } });
    const access = { role: 'guest', expiresAt: w.clock.inDays(1) };
    expect((await call('PUT', `${member}/access`, { as: 'ada', body: access })).status).toBe(200);
    expect((await call('DELETE', member, { as: 'ada' })).status).toBe(204);
  });

  it('refuses an oversize body or shape with a final 400, never internal', async () => {
    const huge = JSON.stringify({ name: 'x'.repeat(REQUEST_BODY_MAX_BYTES) });
    const big = await call('PATCH', `/clubs/${oak()}`, { as: 'ada', rawBody: huge });
    expect(big).toMatchObject({ status: 400, body: { error: { code: 'invalid' } } });
    // Within the body cap, but more rings than a shape may have.
    const ring = POLYGON.coordinates[0]!;
    const rings = { type: 'Polygon', coordinates: Array(SHAPE_LIMITS.rings + 1).fill(ring) };
    const shape = await call('POST', `/clubs/${oak()}/zones`, {
      as: 'ada',
      body: { name: 'Holey', boundary: rings },
    });
    expect(shape).toMatchObject({ status: 400, body: { error: { code: 'invalid' } } });
  });

  it('returns 403 no_club_access to a non-member in the standard error shape', async () => {
    const res = await call('GET', `/clubs/${w.club('Pine Hollow')}`, { as: 'max' });
    expect(res).toEqual({
      status: 403,
      body: { error: { code: 'no_club_access', message: 'no_club_access' } },
    });
  });

  it("returns 403 forbidden to a member refused an admin's read", async () => {
    const res = await call('GET', `/clubs/${w.club('Oak Ridge')}/subscription`, { as: 'max' });
    expect(res).toEqual({
      status: 403,
      body: { error: { code: 'forbidden', message: 'forbidden' } },
    });
  });
});

describe('clubs and roster', () => {
  it('creates a club with the caller as first admin', async () => {
    const res = await call('POST', '/clubs', {
      as: 'cal',
      body: { club: { name: 'Cedar Camp' }, admin: { displayName: 'Cal', initials: 'CA' } },
    });
    expect(res.status).toBe(201);
    const members = await w.data.listMembers(SERVICE, res.body.id);
    expect(members).toEqual([expect.objectContaining({ userId: w.user('cal'), role: 'admin' })]);
  });

  it('a club made on the web reads its radio key at once (UAT) and invites once its plan starts', async () => {
    const created = await call('POST', '/clubs', {
      as: 'cal',
      body: { club: { name: 'Web Club' }, admin: { displayName: 'Cal', initials: 'CA' } },
    });
    const id = created.body.id;
    const secret = await call('GET', `/clubs/${id}/secret`, { as: 'cal' });
    expect(secret.status).toBe(200);
    expect(secret.body.keyVersion).toBe(1);
    const makeInvite = () =>
      call('POST', `/clubs/${id}/invites`, {
        as: 'cal',
        body: { role: 'member', expiresAt: w.clock.inDays(7) },
      });
    // Nobody could redeem it yet (owner bug 2026-12-05): the admin is told why instead.
    expect(await makeInvite()).toMatchObject({
      status: 403,
      body: { error: { code: 'club_inactive' } },
    });
    await w.startPlan(id, { status: 'trialing' });
    expect((await makeInvite()).status).toBe(201);
  });

  it(`an account creates up to ${CLUBS_PER_USER_MAX} clubs, then a final 409 club_limit`, async () => {
    const create = (name: string) =>
      call('POST', '/clubs', {
        as: 'cyd',
        body: { club: { name }, admin: { displayName: 'Cyd', initials: 'CY' } },
      });
    for (let i = 1; i <= CLUBS_PER_USER_MAX; i++)
      expect((await create(`Camp ${i}`)).status).toBe(201);
    const refused = await create('One More');
    expect(refused).toMatchObject({ status: 409, body: { error: { code: 'club_limit' } } });
    expect(isFinalClubApiError(refused.body.error.code)).toBe(true);
  });

  it('rejects a create body that names someone else as admin', async () => {
    const res = await call('POST', '/clubs', {
      as: 'cal',
      body: {
        club: { name: 'X' },
        admin: { displayName: 'X', initials: 'X', userId: w.user('max') },
      },
    });
    expect(res.status).toBe(400);
  });

  it('lets an admin update the club; validates the body', async () => {
    expect(
      (await call('PATCH', `/clubs/${oak()}`, { as: 'ada', body: { overdueGraceMinutes: 45 } }))
        .body,
    ).toMatchObject({ overdueGraceMinutes: 45 });
    expect(
      (await call('PATCH', `/clubs/${oak()}`, { as: 'ada', body: { overdueGraceMinutes: 9999 } }))
        .status,
    ).toBe(400);
  });

  it('location policy: admins only; Zone only refused (409) while a member runs an older app', async () => {
    const path = `/clubs/${oak()}`;
    expect(
      (await call('PATCH', path, { as: 'max', body: { locationPolicy: 'exact' } })).status,
    ).toBe(403);
    expect(
      await call('PATCH', path, { as: 'ada', body: { locationPolicy: 'zone' } }),
    ).toMatchObject({ status: 409, body: { error: { code: 'conflict' } } });
    expect(
      (await call('PATCH', path, { as: 'ada', body: { locationPolicy: 'exact' } })).body,
    ).toMatchObject({ locationPolicy: 'exact' });
  });

  it('roster: member edits own profile; promotions need an admin; keep one admin', async () => {
    const maxPath = `/clubs/${oak()}/members/${w.user('max')}`;
    expect(
      (await call('PATCH', maxPath, { as: 'max', body: { displayName: 'Maxine' } })).status,
    ).toBe(200);
    expect(
      (await call('PUT', `${maxPath}/access`, { as: 'max', body: { role: 'admin' } })).status,
    ).toBe(403);
    const adaAccess = `/clubs/${oak()}/members/${w.user('ada')}/access`;
    expect(await call('PUT', adaAccess, { as: 'ada', body: { role: 'member' } })).toMatchObject({
      status: 409,
      body: { error: { code: 'last_admin' } },
    });
    expect((await call('GET', `/clubs/${oak()}/members`, { as: 'gus' })).body).toHaveLength(4);
  });

  it('puts nobody on the roster but by their own invite: no roster POST (security audit)', async () => {
    const roster = `/clubs/${oak()}/members`;
    const nora = { userId: w.user('nora'), displayName: 'nora', initials: 'NO', role: 'admin' };
    expect((await call('POST', roster, { as: 'ada', body: nora })).status).toBe(405);
    const members = (await call('GET', roster, { as: 'ada' })).body as { userId: string }[];
    expect(members.map((m) => m.userId)).not.toContain(w.user('nora'));
  });
});

describe('input rules on names and dates (refused on the way in, stored data still read)', () => {
  const refused = (res: { status: number; body: unknown }, words: string) =>
    expect(res).toEqual({ status: 400, body: { error: { code: 'invalid', message: words } } });

  it('refuses a name with a line break or control character, never echoing it', async () => {
    const stands = `/clubs/${oak()}/stands`;
    for (const name of NOT_ONE_LINE_NAMES) {
      refused(
        await call('PATCH', `/clubs/${oak()}`, { as: 'ada', body: { name } }),
        TEXT_PROBLEMS.singleLine,
      );
      refused(
        await call('POST', stands, {
          as: 'ada',
          body: { name, type: 'ladder', lat: 40, lon: -90 },
        }),
        TEXT_PROBLEMS.singleLine,
      );
      refused(
        await call('POST', `/clubs/${oak()}/harvests`, {
          as: 'max',
          body: { species: name, harvestedAt: w.clock.inDays(0) },
        }),
        TEXT_PROBLEMS.singleLine,
      );
    }
    refused(
      await call('POST', `/clubs/${oak()}/harvests`, {
        as: 'max',
        body: { species: 'Deer', notes: 'big\u0000one', harvestedAt: w.clock.inDays(0) },
      }),
      TEXT_PROBLEMS.notes,
    );
  });

  it('still reads a name stored with a line break, and lets it be renamed', async () => {
    await w.storeClubFields(oak(), { name: 'Oak\nRidge' });
    expect(await call('GET', `/clubs/${oak()}`, { as: 'max' })).toMatchObject({
      status: 200,
      body: { name: 'Oak\nRidge' },
    });
    const renamed = await call('PATCH', `/clubs/${oak()}`, {
      as: 'ada',
      body: { name: 'Oak Ridge' },
    });
    expect(renamed).toMatchObject({ status: 200, body: { name: 'Oak Ridge' } });
  });

  it('refuses a harvest dated ahead of its clock, on create and update', async () => {
    const harvests = `/clubs/${oak()}/harvests`;
    const ahead = new Date(
      w.clock.now().getTime() + HARVEST_CLOCK_SKEW_MS + MINUTE_MS,
    ).toISOString();
    refused(
      await call('POST', harvests, { as: 'max', body: { species: 'Deer', harvestedAt: ahead } }),
      DATE_PROBLEMS.harvestAhead,
    );
    const logged = await call('POST', harvests, {
      as: 'max',
      body: { species: 'Deer', harvestedAt: w.clock.inDays(0), shared: false },
    });
    expect(logged.status).toBe(201);
    const harvest = `${harvests}/${logged.body.id}`;
    refused(
      await call('PATCH', harvest, { as: 'max', body: { harvestedAt: ahead } }),
      DATE_PROBLEMS.harvestAhead,
    );
    expect((await call('DELETE', harvest, { as: 'max' })).status).toBe(204);
  });

  it("saves a phone's harvest upload once under its own id, however often it is sent", async () => {
    const harvests = `/clubs/${oak()}/harvests`;
    const id = '0e7a5b3c-2d4f-4a6b-9c8d-0e1f2a3b4c5d';
    const body = { id, species: 'Deer', harvestedAt: w.clock.inDays(0) };
    const first = await call('POST', harvests, { as: 'max', body });
    expect(first).toMatchObject({ status: 201, body: { id, userId: w.user('max') } });
    const again = await call('POST', harvests, { as: 'max', body });
    expect(again).toMatchObject({ status: 201, body: first.body });
    const listed = (await call('GET', harvests, { as: 'ada' })).body as { id: string }[];
    expect(listed.filter((h) => h.id === id)).toHaveLength(1);
    expect((await call('DELETE', `${harvests}/${id}`, { as: 'max' })).status).toBe(204);
  });

  it('refuses an invite that stays valid longer than the longest offered', async () => {
    refused(
      await call('POST', `/clubs/${oak()}/invites`, {
        as: 'ada',
        body: { expiresAt: w.clock.inDays(INVITE_DAYS_MAX + 1) },
      }),
      DATE_PROBLEMS.inviteTooLong,
    );
  });

  it('refuses a guest pass that ends more than a year ahead, on an invite or access', async () => {
    const late = w.clock.inDays(GUEST_PASS_DAYS_MAX + 1);
    refused(
      await call('POST', `/clubs/${oak()}/invites`, {
        as: 'ada',
        body: { role: 'guest', expiresAt: w.clock.inDays(1), memberExpiresAt: late },
      }),
      DATE_PROBLEMS.guestPassTooLong,
    );
    refused(
      await call('PUT', `/clubs/${oak()}/members/${w.user('gus')}/access`, {
        as: 'ada',
        body: { role: 'guest', expiresAt: late },
      }),
      DATE_PROBLEMS.guestPassTooLong,
    );
    const made = await call('POST', `/clubs/${oak()}/invites`, {
      as: 'ada',
      body: {
        role: 'guest',
        expiresAt: w.clock.inDays(1),
        memberExpiresAt: w.clock.inDays(GUEST_PASS_DAYS_MAX),
      },
    });
    expect(made.status).toBe(201);
    expect(
      (await call('DELETE', `/clubs/${oak()}/invites/${made.body.id}`, { as: 'ada' })).status,
    ).toBe(204);
  });

  it('refuses a shape with a hole or a second part, never echoing it', async () => {
    const home = `/clubs/${oak()}/properties/${w.property('Home Farm')}`;
    for (const boundary of NOT_ONE_OUTLINE_SHAPES) {
      const sends = [
        call('POST', `/clubs/${oak()}/properties`, {
          as: 'ada',
          body: { name: 'Lease', boundary },
        }),
        call('PATCH', home, { as: 'ada', body: { boundary } }),
        call('PATCH', `/clubs/${oak()}`, { as: 'ada', body: { boundary } }),
        call('POST', `/clubs/${oak()}/zones`, { as: 'ada', body: { name: 'Holed', boundary } }),
      ];
      for (const res of await Promise.all(sends)) refused(res, ONE_OUTLINE.problem);
    }
  });

  it('still reads a stored line with a hole or a second part', async () => {
    const id = w.property('Home Farm');
    const [saved] = (await call('GET', `/clubs/${oak()}/properties`, { as: 'max' })).body;
    try {
      for (const boundary of NOT_ONE_OUTLINE_SHAPES) {
        await w.storePropertyFields(oak(), id, { boundary });
        expect(await call('GET', `/clubs/${oak()}/properties`, { as: 'max' })).toMatchObject({
          status: 200,
          body: [{ id, boundary }],
        });
        const club = await call('GET', `/clubs/${oak()}`, { as: 'max' });
        expect(club.status).toBe(200);
        expect(Number.isFinite(club.body.acreage)).toBe(true);
      }
    } finally {
      await w.storePropertyFields(oak(), id, { boundary: saved.boundary });
    }
  });
});

describe('invites', () => {
  it('admin creates, lists and revokes; a user redeems', async () => {
    const created = await call('POST', `/clubs/${oak()}/invites`, {
      as: 'ada',
      body: { expiresAt: w.clock.inDays(7) },
    });
    expect(created.status).toBe(201);
    expect((await call('GET', `/clubs/${oak()}/invites`, { as: 'max' })).status).toBe(403);

    const joined = await call('POST', '/invites/redeem', {
      as: 'hal',
      body: { token: created.body.token, displayName: 'Hal', initials: 'HB' },
    });
    expect(joined).toMatchObject({ status: 200, body: { role: 'member', userId: w.user('hal') } });

    expect(
      (await call('DELETE', `/clubs/${oak()}/invites/${created.body.id}`, { as: 'ada' })).status,
    ).toBe(204);
    expect((await call('GET', `/clubs/${oak()}/invites`, { as: 'ada' })).body).toEqual([]);
  });

  it('refuses a removed member their old invite (final 403 member_removed); a new one works', async () => {
    const invite = (
      await call('POST', `/clubs/${oak()}/invites`, {
        as: 'ada',
        body: { expiresAt: w.clock.inDays(7) },
      })
    ).body;
    const join = (token: string) =>
      call('POST', '/invites/redeem', {
        as: 'rex',
        body: { token, displayName: 'Rex', initials: 'RX' },
      });
    expect((await join(invite.token)).status).toBe(200);
    w.clock.advance(1000);
    const rex = `/clubs/${oak()}/members/${w.user('rex')}`;
    expect((await call('DELETE', rex, { as: 'ada' })).status).toBe(204);
    w.clock.advance(1000);
    const refused = await join(invite.token);
    expect(refused).toMatchObject({ status: 403, body: { error: { code: 'member_removed' } } });
    expect(isFinalClubApiError(refused.body.error.code)).toBe(true);
    const fresh = (
      await call('POST', `/clubs/${oak()}/invites`, {
        as: 'ada',
        body: { expiresAt: w.clock.inDays(7) },
      })
    ).body;
    expect((await join(fresh.token)).status).toBe(200);
  });

  it('maps redemption failures to their codes', async () => {
    const res = await call('POST', '/invites/redeem', {
      as: 'ivy',
      body: { token: 'f'.repeat(64), displayName: 'Ivy', initials: 'IV' },
    });
    expect(res).toMatchObject({ status: 404, body: { error: { code: 'invite_not_found' } } });
    expect(
      (await call('POST', '/invites/redeem', { as: 'ivy', body: { token: 'short' } })).status,
    ).toBe(400);
  });

  it('under Zone only, admits an app that reports its level; tells an older one to update (409)', async () => {
    const pat = `/clubs/${pine()}/members/${w.user('pat')}`;
    const level = { appLevel: APP_FEATURE_LEVEL };
    expect((await call('PATCH', pat, { as: 'pat', body: level })).status).toBe(200);
    const club = `/clubs/${pine()}`;
    expect(
      (await call('PATCH', club, { as: 'pat', body: { locationPolicy: 'zone' } })).status,
    ).toBe(200);
    const invite = await call('POST', `${club}/invites`, {
      as: 'pat',
      body: { expiresAt: w.clock.inDays(7) },
    });
    const join = (body: object) =>
      call('POST', '/invites/redeem', {
        as: 'quinn',
        body: { token: invite.body.token, displayName: 'Quinn', initials: 'QU', ...body },
      });
    expect(await join({})).toMatchObject({
      status: 409,
      body: { error: { code: 'app_update_required', message: ZONE_ONLY_UPDATE_TO_JOIN } },
    });
    expect(await join(level)).toMatchObject({ status: 200, body: level });
    // Only Quinn's own app says what it can do.
    const quinn = `/clubs/${pine()}/members/${w.user('quinn')}`;
    expect((await call('PATCH', quinn, { as: 'pat', body: level })).status).toBe(403);
    expect(
      (await call('PATCH', club, { as: 'pat', body: { locationPolicy: 'exact' } })).status,
    ).toBe(200);
  });
});

describe('stands, zones and harvests', () => {
  it('admin creates a stand with a server-assigned mesh id; members read; clients cannot set it', async () => {
    const path = `/clubs/${oak()}/stands`;
    const stand = { name: 'Field Blind', type: 'ground_blind', lat: 40, lon: -90 };
    const created = await call('POST', path, { as: 'ada', body: stand });
    expect(created).toMatchObject({ status: 201, body: { meshId: 2 } });
    expect((await call('POST', path, { as: 'ada', body: { ...stand, meshId: 9 } })).status).toBe(
      400,
    );
    expect((await call('POST', path, { as: 'max', body: stand })).status).toBe(403);
    expect((await call('GET', path, { as: 'max' })).body).toHaveLength(2);
    expect(
      (await call('PATCH', `${path}/${created.body.id}`, { as: 'ada', body: { active: false } }))
        .body,
    ).toMatchObject({ active: false });
    expect((await call('DELETE', `${path}/${created.body.id}`, { as: 'ada' })).status).toBe(204);
  });

  it('zones and shared harvests', async () => {
    expect((await call('GET', `/clubs/${oak()}/zones`, { as: 'gus' })).body).toHaveLength(1);
    const logged = await call('POST', `/clubs/${oak()}/harvests`, {
      as: 'max',
      body: { species: 'whitetail', harvestedAt: w.clock.inDays(0) },
    });
    expect(logged).toMatchObject({ status: 201, body: { userId: w.user('max'), shared: true } });
    expect((await call('GET', `/clubs/${oak()}/harvests`, { as: 'gus' })).body).toHaveLength(1);
  });
});

describe('zones', () => {
  /** A small box in Home Farm's north-west corner (the triangle POLYGON). */
  const corner = (i: number) =>
    propertyLinePolygon([
      [-90 + i * 0.001, 40.008],
      [-89.999 + i * 0.001, 40.008],
      [-89.999 + i * 0.001, 40.009],
      [-90 + i * 0.001, 40.009],
    ]);

  it('refuses a zone that breaks the rule with 400, in the rule’s words', async () => {
    const path = `/clubs/${oak()}/zones`;
    const [north40] = (await call('GET', path, { as: 'ada' })).body as { id: string }[];
    // North 40 covers the whole property: a new zone anywhere on it overlaps.
    const res = await call('POST', path, {
      as: 'ada',
      body: { name: 'Zone 2', boundary: corner(1) },
    });
    expect(res).toMatchObject({
      status: 400,
      body: { error: { code: 'invalid', message: ZONE_PROBLEMS.overlapsZone('North 40') } },
    });
    await call('PATCH', `${path}/${north40!.id}`, { as: 'ada', body: { boundary: corner(0) } });
    const made = await call('POST', path, {
      as: 'ada',
      body: { name: 'Zone 2', boundary: corner(1) },
    });
    expect(made).toMatchObject({ status: 201, body: { name: 'Zone 2' } });
    const off = await call('POST', path, {
      as: 'ada',
      body: {
        name: 'Off',
        boundary: propertyLinePolygon([
          [-80, 30],
          [-79.99, 30],
          [-79.99, 30.01],
        ]),
      },
    });
    expect(off).toMatchObject({
      status: 400,
      body: { error: { message: ZONE_PROBLEMS.outsideProperty() } },
    });
  });

  it('still serves apps from before zones at /areas, and their stands’ areaId', async () => {
    const old = `/clubs/${oak()}/areas`;
    const zones = (await call('GET', `/clubs/${oak()}/zones`, { as: 'max' })).body;
    expect((await call('GET', old, { as: 'max' })).body).toEqual(zones);
    const [north40] = zones as { id: string }[];
    await call('PATCH', `${old}/${north40!.id}`, { as: 'ada', body: { boundary: corner(0) } });
    // An old app sends no propertyId: the zone gets the property it is drawn in.
    const made = await call('POST', old, {
      as: 'ada',
      body: { name: 'Old app', boundary: corner(2) },
    });
    expect(made).toMatchObject({ status: 201, body: { propertyId: w.property('Home Farm') } });
    // An old app's stand sends and reads its zone as areaId: taken, dropped, worked out on reads.
    const stand = await call('POST', `/clubs/${oak()}/stands`, {
      as: 'ada',
      body: {
        name: 'Old Ladder',
        type: 'ladder',
        lat: 40.0085,
        lon: -89.9975,
        areaId: north40!.id,
      },
    });
    expect(stand).toMatchObject({ status: 201, body: { areaId: made.body.id } });
    expect((await call('DELETE', `${old}/${made.body.id}`, { as: 'ada' })).status).toBe(204);
  });
});

describe('club secret', () => {
  it('admins read it as base64; members cannot', async () => {
    const res = await call('GET', `/clubs/${oak()}/secret`, { as: 'ada' });
    expect(res.body).toMatchObject({
      channelKey: Buffer.from(keyOf('ab')).toString('base64'),
      keyVersion: 2, // the seed resets the key the club was created with
    });
    expect((await call('GET', `/clubs/${oak()}/secret`, { as: 'max' })).status).toBe(403);
  });

  it('admins rotate it; a wrong-length key is rejected', async () => {
    const channelKey = Buffer.from(keyOf('ef')).toString('base64');
    const res = await call('PUT', `/clubs/${oak()}/secret`, { as: 'ada', body: { channelKey } });
    expect(res.body).toMatchObject({ channelKey, keyVersion: 3 });
    const short = Buffer.alloc(16).toString('base64');
    expect(
      (await call('PUT', `/clubs/${oak()}/secret`, { as: 'ada', body: { channelKey: short } }))
        .status,
    ).toBe(400);
  });
});

describe('billing', () => {
  /** A club whose subscription ended: its admin (lou) may start Checkout again. */
  let lapsed: string;
  beforeAll(async () => {
    lapsed = await w.createClub('Lapsed Camp', 'lou', { status: 'canceled' });
  });

  it('admins read the subscription status', async () => {
    expect((await call('GET', `/clubs/${oak()}/subscription`, { as: 'ada' })).body).toMatchObject({
      subscription: { status: 'active' },
    });
    expect((await call('GET', `/clubs/${oak()}/subscription`, { as: 'max' })).status).toBe(403);
  });

  it('a club with no subscription yet answers 200 { subscription: null }', async () => {
    const created = await call('POST', '/clubs', {
      as: 'nora',
      body: { club: { name: 'Fresh Club' }, admin: { displayName: 'Nora', initials: 'NO' } },
    });
    const res = await call('GET', `/clubs/${created.body.id}/subscription`, { as: 'nora' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ subscription: null, trialAvailable: true });
  });

  it('any member reads the entitlement; outsiders cannot', async () => {
    const res = await call('GET', `/clubs/${oak()}/entitlement`, { as: 'gus' });
    expect(res.body).toMatchObject({
      clubId: oak(),
      status: 'active',
      featuresUntil: expect.any(String),
    });
    expect((await call('GET', `/clubs/${oak()}/entitlement`, { as: 'nora' })).status).toBe(403);
  });

  it('signs the entitlement end to end: an SSM-style PEM key in the API, the phone verifies', async () => {
    // A throwaway key pair: the private key as SSM keeps it (PKCS#8 PEM), the public key as
    // cloud.ts lists it for phones (JWK x).
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
    const trusted = [publicKey.export({ format: 'jwk' }).x!];
    // As the Lambda wires it (infra/lambda/club-api): the PEM read once, then entitlementSigner.
    const signing = makeApi(TEST_STRIPE_PRICES, {
      entitlementSigner: async () => entitlementSigner(pem),
    });
    const signed = await call('GET', `/clubs/${oak()}/entitlement`, { as: 'gus', via: signing });
    expect(signed.status).toBe(200);

    // The phone's own check (app/src/club/entitlement.ts): signature, club and key, then expiry.
    const claims = verifyEntitlementToken(signed.body.token, oak(), trusted);
    expect(claims).toMatchObject({ clubId: oak(), featuresUntil: signed.body.featuresUntil });
    expect(hasClubFeatures({ featuresUntil: Date.parse(claims!.featuresUntil) }, Date.now())).toBe(
      true,
    );
    expect(verifyEntitlementToken(signed.body.token, pine(), trusted)).toBeNull();
    expect(
      verifyEntitlementToken(signed.body.token, oak(), [testEntitlementSigner().publicKey]),
    ).toBeNull();

    // No key in SSM yet: the entitlement still answers (the sync goes on), unsigned and logged.
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const keyless = makeApi(TEST_STRIPE_PRICES, {
      entitlementSigner: () => Promise.reject(new Error('ParameterNotFound')),
    });
    const unsigned = await call('GET', `/clubs/${oak()}/entitlement`, { as: 'gus', via: keyless });
    expect(unsigned.status).toBe(200);
    expect(unsigned.body.token).toBeUndefined();
    expect(log.mock.calls.some(([line]) => String(line).includes('entitlement_unsigned'))).toBe(
      true,
    );
  });

  it('refuses a second Checkout while the club has a live subscription', async () => {
    createCheckoutSession.mockClear();
    expect(
      await call('POST', `/clubs/${oak()}/checkout`, {
        as: 'ada',
        body: { planId: 'club_standard' },
      }),
    ).toMatchObject({ status: 409, body: { error: { code: 'conflict' } } });
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it.each([
    ['yearly by default', {}, TEST_STRIPE_PRICES.club_standard.year],
    ['monthly when chosen', { interval: 'month' }, TEST_STRIPE_PRICES.club_standard.month],
  ])(
    'starts Stripe Checkout (%s) again for a lapsed club, with no second trial (security audit)',
    async (_, choice, price) => {
      // Each case is a Checkout of its own: the one before it has closed (CHECKOUT_OPEN_MINUTES).
      w.clock.advance(CHECKOUT_OPEN_MINUTES * MINUTE_MS);
      createCheckoutSession.mockClear();
      const res = await call('POST', `/clubs/${lapsed}/checkout`, {
        as: 'lou',
        body: { planId: 'club_standard', source: 'pricing_cta', ...choice },
      });
      expect(res).toEqual({ status: 200, body: { url: 'https://checkout.stripe.test/s' } });
      const interval = 'interval' in choice ? choice.interval : 'year';
      const metadata = {
        club_id: lapsed,
        plan_id: 'club_standard',
        source: 'pricing_cta',
        interval,
      };
      expect(createCheckoutSession).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'subscription',
          line_items: [{ price, quantity: 1 }],
          client_reference_id: lapsed,
          // Subscribing again keeps the club on its Stripe customer.
          customer: `cus_${lapsed}`,
          metadata,
          subscription_data: { metadata },
        }),
      );
    },
  );

  it('refuses another Checkout while the last is open, and Billing reads when it started', async () => {
    createCheckoutSession.mockClear();
    const res = await call('POST', `/clubs/${lapsed}/checkout`, {
      as: 'lou',
      body: { planId: 'club_standard' },
    });
    expect(res).toMatchObject({ status: 409, body: { error: { code: 'checkout_open' } } });
    expect(createCheckoutSession).not.toHaveBeenCalled();
    const billing = await call('GET', `/clubs/${lapsed}/subscription`, { as: 'lou' });
    expect(billing.body).toMatchObject({ checkoutStartedAt: w.clock.now().toISOString() });
  });

  it("a lapsed club's Billing says there is no trial", async () => {
    const res = await call('GET', `/clubs/${lapsed}/subscription`, { as: 'lou' });
    expect(res.body).toMatchObject({ subscription: { status: 'canceled' }, trialAvailable: false });
  });

  it('starts Checkout without a customer for a club that never subscribed', async () => {
    const created = await call('POST', '/clubs', {
      as: 'nell',
      body: { club: { name: 'First Season' }, admin: { displayName: 'Nell', initials: 'NE' } },
    });
    createCheckoutSession.mockClear();
    const path = `/clubs/${created.body.id}/checkout`;
    expect(
      (await call('POST', path, { as: 'nell', body: { planId: 'club_standard' } })).status,
    ).toBe(200);
    expect(createCheckoutSession).toHaveBeenCalledWith(
      expect.not.objectContaining({ customer: expect.anything() }),
    );
    const metadata = {
      club_id: created.body.id,
      plan_id: 'club_standard',
      source: 'direct',
      interval: 'year',
    };
    expect(createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        subscription_data: { metadata, trial_period_days: CLUB_PRICING.trialDays },
      }),
    );
  });

  it("the same creator's next club starts Checkout without a trial (security audit)", async () => {
    const created = await call('POST', '/clubs', {
      as: 'nell',
      body: { club: { name: 'Second Season' }, admin: { displayName: 'Nell', initials: 'NE' } },
    });
    const id = created.body.id;
    expect((await call('GET', `/clubs/${id}/subscription`, { as: 'nell' })).body).toEqual({
      subscription: null,
      trialAvailable: false,
    });
    createCheckoutSession.mockClear();
    const path = `/clubs/${id}/checkout`;
    expect(
      (await call('POST', path, { as: 'nell', body: { planId: 'club_standard' } })).status,
    ).toBe(200);
    expect(createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        subscription_data: {
          metadata: { club_id: id, plan_id: 'club_standard', source: 'direct', interval: 'year' },
        },
      }),
    );
  });

  it('refuses checkout for members, unknown plans or intervals, and plans without a price', async () => {
    const path = `/clubs/${lapsed}/checkout`;
    await w.addMember('Lapsed Camp', 'lex');
    expect(
      (await call('POST', path, { as: 'lex', body: { planId: 'club_standard' } })).status,
    ).toBe(403);
    expect((await call('POST', path, { as: 'lou', body: { planId: 'no_such_plan' } })).status).toBe(
      400,
    );
    expect(
      (await call('POST', path, { as: 'lou', body: { planId: 'club_standard', interval: 'week' } }))
        .status,
    ).toBe(400);
    await w.data.putPlan(SERVICE, { id: 'unpriced', name: 'Unpriced', active: true });
    expect(await call('POST', path, { as: 'lou', body: { planId: 'unpriced' } })).toMatchObject({
      status: 503,
      body: { error: { code: 'not_configured' } },
    });
  });
});

describe('billing portal', () => {
  const path = () => `/clubs/${oak()}/billing-portal`;

  it("opens Stripe's customer portal for the club's customer, back to Billing", async () => {
    expect(await call('POST', path(), { as: 'ada' })).toMatchObject({
      status: 200,
      body: { url: 'https://billing.stripe.test/p' },
    });
    expect(createPortalSession).toHaveBeenCalledWith({
      customer: `cus_${oak()}`,
      return_url: PORTAL_RETURN,
    });
  });

  it('is for admins only, and needs a subscription', async () => {
    expect((await call('POST', path(), { as: 'max' })).status).toBe(403);
    const created = await call('POST', '/clubs', {
      as: 'nora',
      body: { club: { name: 'No Sub Club' }, admin: { displayName: 'Nora', initials: 'NO' } },
    });
    expect(
      (await call('POST', `/clubs/${created.body.id}/billing-portal`, { as: 'nora' })).status,
    ).toBe(404);
  });

  it('answers not_configured, like Checkout, while Stripe prices are unset', async () => {
    expect(await call('POST', path(), { as: 'ada', via: makeApi({}) })).toMatchObject({
      status: 503,
      body: { error: { code: 'not_configured' } },
    });
  });
});

describe('properties', () => {
  const path = () => `/clubs/${oak()}/properties`;
  const lease = box(-89, 41);

  it('lists them to members, and lets only admins add, rename and delete them', async () => {
    const listed = await call('GET', path(), { as: 'gus' });
    expect(listed).toMatchObject({ status: 200, body: [{ name: 'Home Farm', meshId: 1 }] });
    const body = { name: 'Creek Lease', boundary: lease };
    expect((await call('POST', path(), { as: 'max', body })).status).toBe(403);
    const created = await call('POST', path(), { as: 'ada', body });
    expect(created).toMatchObject({ status: 201, body: { name: 'Creek Lease', meshId: 2 } });
    const id = (created.body as Property).id;
    const renamed = await call('PATCH', `${path()}/${id}`, { as: 'ada', body: { name: 'North' } });
    expect(renamed).toMatchObject({ status: 200, body: { name: 'North' } });
    expect((await call('DELETE', `${path()}/${id}`, { as: 'max' })).status).toBe(403);
    expect((await call('DELETE', `${path()}/${id}`, { as: 'ada' })).status).toBe(204);
  });

  it("deletes a property's map pack files with it, and none of another property's", async () => {
    const made = await w.data.createProperty(SERVICE, oak(), {
      name: 'Pack Lease',
      boundary: lease,
    });
    const pack = await w.readyPack('Oak Ridge', made.id);
    const home = await w.readyPack('Oak Ridge', w.property('Home Farm'));
    const filesOf = (packId: string) => w.packFiles.list(mapPackFilesPrefix(oak(), packId));
    const homeFiles = await filesOf(home.id);
    expect((await filesOf(pack.id)).length).toBeGreaterThan(0);

    expect((await call('DELETE', `${path()}/${made.id}`, { as: 'max' })).status).toBe(403);
    expect((await filesOf(pack.id)).length).toBeGreaterThan(0);
    expect((await call('DELETE', `${path()}/${made.id}`, { as: 'ada' })).status).toBe(204);
    expect(await filesOf(pack.id)).toEqual([]);
    expect(await filesOf(home.id)).toEqual(homeFiles);
    await w.data.deleteMapPack(SERVICE, oak(), home.id);
  });

  it('refuses one on another property’s ground, in the rule’s words', async () => {
    const res = await call('POST', path(), {
      as: 'ada',
      body: { name: 'Again', boundary: POLYGON },
    });
    expect(res).toMatchObject({
      status: 400,
      body: {
        error: { code: 'invalid', message: PROPERTY_PROBLEMS.overlapsProperty('Home Farm') },
      },
    });
  });

  it('still gives the club its first property’s line as `boundary`, for older apps', async () => {
    expect((await call('GET', `/clubs/${oak()}`, { as: 'max' })).body).toMatchObject({
      boundary: POLYGON,
    });
  });
});

describe('map packs', () => {
  const path = () => `/clubs/${oak()}/map-packs`;

  it('asks for a property first', async () => {
    await w.data.deleteProperty(SERVICE, oak(), w.property('Home Farm'));
    expect(await call('POST', path(), { as: 'ada', body: { basemap: 'topo' } })).toMatchObject({
      status: 400,
      body: { error: { code: 'invalid', message: MAP_PACK_PROPERTY.none } },
    });
  });

  const packs = async () => (await call('GET', path(), { as: 'max' })).body as MapPack[];

  it('starts a build for an admin, answers 202 and lists the pack as building', async () => {
    await w.data.updateClub(SERVICE, oak(), { boundary: POLYGON });
    const res = await call('POST', path(), { as: 'ada', body: { basemap: 'aerial', maxZoom: 14 } });
    expect(res).toMatchObject({
      status: 202,
      body: { packId: expect.any(String), tiles: expect.any(Number), bytes: expect.any(Number) },
    });
    const { packId } = res.body as MapPackRequestResponse;
    expect(startMapPackBuild).toHaveBeenCalledWith({
      clubId: oak(),
      packId,
      basemap: 'aerial',
      minZoom: 8,
      maxZoom: 14,
      bounds: [-90, 40, -89.99, 40.01],
      // Its map_pack_built is the asking admin's (productEvents).
      requestedBy: w.user('ada'),
    });
    expect(await packs()).toEqual([
      expect.objectContaining({ id: packId, status: 'building', source: 'usgs-imagery' }),
    ]);
  });

  it('allows one build at a time per club (409 while one is pending)', async () => {
    const res = await call('POST', path(), { as: 'ada', body: { basemap: 'topo' } });
    expect(res).toMatchObject({ status: 409, body: { error: { code: 'conflict' } } });
    const [pending] = await packs();
    await w.data.finishMapPack(SERVICE, oak(), pending!.id, {
      sizeBytes: 10,
      builtAt: new Date().toISOString(),
    });
  });

  it('marks the pack failed and frees the club when the builder cannot be started', async () => {
    startMapPackBuild.mockRejectedValueOnce(new Error('lambda throttled'));
    expect((await call('POST', path(), { as: 'ada', body: { basemap: 'topo' } })).status).toBe(500);
    expect((await packs()).map((p) => p.status).sort()).toEqual(['failed', 'ready']);
    expect((await call('POST', path(), { as: 'ada', body: { basemap: 'topo' } })).status).toBe(202);
  });

  it('refuses members, unknown basemaps and properties over the caps', async () => {
    expect((await call('POST', path(), { as: 'max', body: { basemap: 'topo' } })).status).toBe(403);
    expect((await call('POST', path(), { as: 'ada', body: { basemap: 'satellite' } })).status).toBe(
      400,
    );
    // Far over the caps. The shared property-line rule now refuses such a line on save, so it is
    // stored directly, as a club saved before the rule would hold it; the map-pack request's own
    // size check is the second line of defence.
    const huge: Polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [-95, 35],
          [-95, 45],
          [-85, 45],
          [-95, 35],
        ],
      ],
    };
    await expectCode(w.data.updateClub(SERVICE, oak(), { boundary: huge }), 'invalid');
    const [first] = await w.data.listProperties(SERVICE, oak());
    await w.storePropertyFields(oak(), first!.id, { boundary: huge });
    expect((await w.data.getClub(SERVICE, oak())).boundary).toEqual(huge);
    expect(await call('POST', path(), { as: 'ada', body: { basemap: 'topo' } })).toMatchObject({
      status: 400,
      body: { error: { code: 'invalid' } },
    });
  });

  it('needs an active subscription', async () => {
    await w.data.applyStripeEvent(SERVICE, {
      eventId: 'evt_mappack_lapsed',
      clubId: w.club('Pine Hollow'),
      stripeCustomerId: 'cus_pine',
      stripeSubscriptionId: `sub_${w.club('Pine Hollow')}`,
      planId: 'club_standard',
      status: 'canceled',
    });
    const res = await call('POST', `/clubs/${w.club('Pine Hollow')}/map-packs`, {
      as: 'pat',
      body: { basemap: 'topo' },
    });
    expect(res).toMatchObject({ status: 403, body: { error: { code: 'club_inactive' } } });
  });
});

describe('street address search (geocode)', () => {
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

describe('operator routes (read-only, operators only)', () => {
  /** A request with its answer's headers too. */
  async function operatorCall(as: string, path: string, query?: Record<string, string>) {
    const res = await api(
      urlEvent('GET', path, {
        ...(query ? { query } : {}),
        headers: { authorization: `Bearer ${pool.accessToken(w.user(as))}` },
      }),
    );
    return { status: res.statusCode, body: JSON.parse(res.body), headers: res.headers };
  }

  beforeAll(async () => {
    w.makeOperator('owner');
    await w.siteForms().addContactMessage({
      name: 'Sam Hill',
      email: 'sam@example.com',
      message: 'When does the beta open?',
    });
  });

  it('GET /operator/me says who is an operator, never cached', async () => {
    const owner = await operatorCall('owner', '/operator/me');
    expect(owner.status).toBe(200);
    expect(owner.body).toEqual({ operator: true });
    expect(owner.headers['cache-control']).toBe('no-store');
    // A club admin is not an operator.
    expect((await operatorCall('max', '/operator/me')).body).toEqual({ operator: false });
  });

  it('GET /operator/contact-messages lists them for operators, 403 for anyone else', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const owner = await operatorCall('owner', '/operator/contact-messages');
    expect(owner.status).toBe(200);
    expect(owner.headers['cache-control']).toBe('no-store');
    expect(owner.body.messages).toEqual([
      expect.objectContaining({ name: 'Sam Hill', message: 'When does the beta open?' }),
    ]);
    const admin = await operatorCall('max', '/operator/contact-messages');
    expect(admin.status).toBe(403);
    expect(admin.body.error.code).toBe('forbidden');
    // Logs carry the route and status only: never a name, an address or a message.
    const logged = log.mock.calls.flat().join('\n');
    expect(logged).toContain('/operator/contact-messages');
    expect(logged).not.toMatch(/Sam Hill|sam@example|beta open/);
  });

  it('refuses a cursor it never gave with 400', async () => {
    const res = await operatorCall('owner', '/operator/contact-messages', {
      [OPERATOR_PAGING.cursorParam]: 'e30',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid');
  });

  it('GET /operator/site-visits reports the visit counts to operators, 403 for anyone else', async () => {
    const day = new Date().toISOString().slice(0, 10);
    await w.pageViews().countPageView({ day, path: '/pricing', ref: 'forum.example.org' });
    const owner = await operatorCall('owner', API_PATHS.operatorSiteVisits, {
      [SITE_VISITS_REPORT.daysParam]: '7',
    });
    expect(owner.status).toBe(200);
    expect(owner.headers['cache-control']).toBe('no-store');
    expect(SiteVisitsReportSchema.parse(owner.body).days).toHaveLength(7);
    expect(owner.body.days.at(-1)).toEqual({ day, paths: [{ path: '/pricing', views: 1 }] });
    expect(owner.body.referrers).toEqual([{ host: 'forum.example.org', views: 1 }]);
    expect(owner.body.shareLinks).toEqual([
      { share: 'share', views: 0 },
      { share: 'party', views: 0 },
      { share: 'invite', views: 0 },
    ]);
    // The default span.
    const all = await operatorCall('owner', API_PATHS.operatorSiteVisits);
    expect(all.body.days).toHaveLength(SITE_VISITS_REPORT.defaultDays);

    const admin = await operatorCall('max', API_PATHS.operatorSiteVisits);
    expect(admin.status).toBe(403);
    expect(admin.body.error.code).toBe('forbidden');
    // Not even a bad span tells a non-operator anything but 403.
    const badSpan = await operatorCall('max', API_PATHS.operatorSiteVisits, {
      [SITE_VISITS_REPORT.daysParam]: '999',
    });
    expect(badSpan.status).toBe(403);
  });

  it('GET /operator/metrics answers the latest snapshots and their block to operators only', async () => {
    const none = await operatorCall('owner', API_PATHS.operatorMetrics);
    expect(none.status).toBe(200);
    expect(none.headers['cache-control']).toBe('no-store');
    expect(MetricsReportSchema.parse(none.body)).toEqual({
      day: null,
      week: null,
      text: 'METRICS: no snapshot yet',
    });
    const { day, week } = await w.data.writeMetricsSnapshots(SERVICE, new Set());
    const owner = await operatorCall('owner', API_PATHS.operatorMetrics);
    expect(MetricsReportSchema.parse(owner.body)).toEqual({
      day,
      week,
      text: formatMetricsReport({ day, week }),
    });
    const admin = await operatorCall('max', API_PATHS.operatorMetrics);
    expect(admin.status).toBe(403);
    expect(admin.body.error.code).toBe('forbidden');
    expect((await call('GET', API_PATHS.operatorMetrics)).status).toBe(401);
  });

  it('refuses a site-visits span outside 1 to 90 days with 400', async () => {
    const res = await operatorCall('owner', API_PATHS.operatorSiteVisits, {
      [SITE_VISITS_REPORT.daysParam]: String(SITE_VISITS_REPORT.maxDays + 1),
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid');
  });

  it('needs a token (401)', async () => {
    expect((await call('GET', '/operator/me')).status).toBe(401);
    expect((await call('GET', '/operator/contact-messages')).status).toBe(401);
    expect((await call('GET', API_PATHS.operatorSiteVisits)).status).toBe(401);
  });
});
