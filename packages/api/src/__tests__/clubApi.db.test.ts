// Club API handler end to end: Function URL event → JWT check → routes → club-data on
// DynamoDB Local. Permission rules themselves are covered in club-data's tests; these
// check the HTTP contract (status codes, error shape, auth, body validation).
import { POLYGON } from '@huntclub/club-data/testing';
import { SERVICE } from '@huntclub/club-data';
import { REQUEST_BODY_MAX_BYTES, SHAPE_LIMITS } from '@huntclub/shared';
import { TEST_POOL } from '../testing/jwt';
import { call, oak, pool, useClubApiWorld, w } from '../testing/clubApiWorld';

useClubApiWorld();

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
});

describe('routing and errors', () => {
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
