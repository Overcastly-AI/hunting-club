// Club API end to end on DynamoDB Local: invites, stands, zones and harvests.
import {
  APP_FEATURE_LEVEL,
  propertyLinePolygon,
  ZONE_ONLY_UPDATE_TO_JOIN,
  isFinalClubApiError,
  ZONE_PROBLEMS,
} from '@huntclub/shared';
import { call, oak, pine, useClubApiWorld, w } from '../testing/clubApiWorld';

useClubApiWorld();

/** A small box in Home Farm's north-west corner (the triangle POLYGON). */
const corner = (i: number) =>
  propertyLinePolygon([
    [-90 + i * 0.001, 40.008],
    [-89.999 + i * 0.001, 40.008],
    [-89.999 + i * 0.001, 40.009],
    [-90 + i * 0.001, 40.009],
  ]);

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
});

describe('invites', () => {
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
});

describe('zones', () => {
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
