// Club API end to end on DynamoDB Local: clubs, the roster, the club secret and the billing portal.
import { keyOf } from '@huntclub/club-data/testing';
import { SERVICE } from '@huntclub/club-data';
import { CLUBS_PER_USER_MAX, isFinalClubApiError } from '@huntclub/shared';
import {
  call,
  createPortalSession,
  makeApi,
  oak,
  PORTAL_RETURN,
  useClubApiWorld,
  w,
} from '../testing/clubApiWorld';

useClubApiWorld();

const path = () => `/clubs/${oak()}/billing-portal`;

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
});

describe('clubs and roster', () => {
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

  it("time zone: an admin sets the club's, validated; a member cannot", async () => {
    const path = `/clubs/${oak()}`;
    expect(
      (await call('PATCH', path, { as: 'ada', body: { timeZone: 'America/Chicago' } })).body,
    ).toMatchObject({ timeZone: 'America/Chicago' });
    expect((await call('PATCH', path, { as: 'ada', body: { timeZone: '+01:00' } })).status).toBe(
      400,
    );
    expect(
      (await call('PATCH', path, { as: 'max', body: { timeZone: 'America/Denver' } })).status,
    ).toBe(403);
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
});

describe('clubs and roster', () => {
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

describe('billing portal', () => {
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
