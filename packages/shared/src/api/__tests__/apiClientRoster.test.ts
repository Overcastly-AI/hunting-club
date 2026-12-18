// The club API client's club, invite, checkout, member and account calls.

import { ClubApiRequestError } from '../apiClient';
import { PROPERTY_LINE_PROBLEMS, propertyLinePolygon } from '../../map/propertyLine';
import { SAMPLE_PROPERTY } from '../../sample';

import { CLUB, ISO, client } from '../../testing/apiClientFixtures';

describe('club API client', () => {
  it("lists a club's invites with GET and checks them against the shared schema", async () => {
    const invite = {
      id: '00000000-0000-4000-8000-0000000000f1',
      clubId: CLUB,
      token: 'cd'.repeat(32),
      role: 'guest',
      uses: 0,
      expiresAt: ISO,
      createdAt: ISO,
      updatedAt: ISO,
    };
    const { api, calls } = client([
      { status: 200, body: [invite] },
      { status: 200, body: [{ ...invite, uses: -1 }] },
    ]);
    expect(await api.listInvites(CLUB)).toEqual([invite]);
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['GET', `https://api.test/clubs/${CLUB}/invites`],
    ]);
    await expect(api.listInvites(CLUB)).rejects.toMatchObject({ code: 'bad_response' });
  });

  it('starts Checkout and returns only an https Stripe URL', async () => {
    const url = 'https://checkout.stripe.com/c/pay/cs_test_1';
    const { api, calls } = client([
      { status: 200, body: { url } },
      { status: 200, body: { url: 'javascript:alert(1)' } },
    ]);
    expect(await api.startCheckout(CLUB, { planId: 'club_standard' })).toEqual({ url });
    expect(calls[0]).toMatchObject({
      method: 'POST',
      url: `https://api.test/clubs/${CLUB}/checkout`,
      body: { planId: 'club_standard' },
    });
    await expect(api.startCheckout(CLUB, { planId: 'club_standard' })).rejects.toMatchObject({
      code: 'bad_response',
    });
  });
});

describe('club API client', () => {
  it("updates a member's name with PATCH, normalized by the shared rule, and refuses a bad one", async () => {
    const USER = '64d824c8-a0d1-70a9-fdfc-1f8138e91b49';
    const member = {
      clubId: CLUB,
      userId: USER,
      displayName: 'Jane Doe',
      initials: 'JD',
      role: 'admin',
      createdAt: ISO,
      updatedAt: ISO,
    };
    const { api, calls } = client([{ status: 200, body: member }]);
    expect(
      await api.updateMemberProfile(CLUB, USER, { displayName: '  Jane   Doe ', initials: 'JD' }),
    ).toEqual(member);
    expect(calls[0]).toMatchObject({
      method: 'PATCH',
      url: `https://api.test/clubs/${CLUB}/members/${USER}`,
      body: { displayName: 'Jane Doe', initials: 'JD' },
    });
    await expect(
      api.updateMemberProfile(CLUB, USER, { displayName: 'jane_doe' }),
    ).rejects.toThrow();
    expect(calls).toHaveLength(1);
  });
});

describe('club API client', () => {
  it("changes a member's role, removes them and revokes an invite at the shared paths", async () => {
    const USER = '64d824c8-a0d1-70a9-fdfc-1f8138e91b49';
    const INVITE = '00000000-0000-4000-8000-000000000009';
    const expiresAt = '2026-12-20T00:00:00.000Z';
    const guest = {
      clubId: CLUB,
      userId: USER,
      displayName: 'Jane Doe',
      initials: 'JD',
      role: 'guest',
      expiresAt,
      createdAt: ISO,
      updatedAt: ISO,
    };
    const { api, calls } = client([
      { status: 200, body: guest },
      { status: 409, body: { error: { code: 'last_admin', message: 'keep one admin' } } },
      { status: 204 },
      { status: 204 },
    ]);
    expect(await api.setMemberAccess(CLUB, USER, { role: 'guest', expiresAt })).toEqual(guest);
    await expect(api.setMemberAccess(CLUB, USER, { role: 'member' })).rejects.toMatchObject({
      code: 'last_admin',
    });
    await api.removeMember(CLUB, USER);
    await api.revokeInvite(CLUB, INVITE);
    expect(calls.map((c) => `${c.method} ${c.url.replace('https://api.test', '')}`)).toEqual([
      `PUT /clubs/${CLUB}/members/${USER}/access`,
      `PUT /clubs/${CLUB}/members/${USER}/access`,
      `DELETE /clubs/${CLUB}/members/${USER}`,
      `DELETE /clubs/${CLUB}/invites/${INVITE}`,
    ]);
    expect(calls[0]!.body).toEqual({ role: 'guest', expiresAt });
    // Refused before sending: only a guest pass ends.
    await expect(api.setMemberAccess(CLUB, USER, { role: 'member', expiresAt })).rejects.toThrow();
    expect(calls).toHaveLength(4);
  });
});

describe('club API client', () => {
  it('deletes the account with DELETE /me; a sole_admin refusal carries its clubs', async () => {
    const blocked = { id: CLUB, name: 'Oak Ridge', livePlan: true };
    const { api, calls } = client([
      { status: 409, body: { error: { code: 'sole_admin', message: 'm', clubs: [blocked] } } },
      { status: 409, body: { error: { code: 'sole_admin', message: 'm', clubs: [{ id: 1 }] } } },
      { status: 204 },
    ]);
    const refused = await api.deleteMyAccount().catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(ClubApiRequestError);
    expect(refused).toMatchObject({ code: 'sole_admin', status: 409, clubs: [blocked] });
    // A malformed list is no list (never shown half read).
    await expect(api.deleteMyAccount()).rejects.toMatchObject({ code: 'sole_admin', clubs: [] });
    await expect(api.deleteMyAccount()).resolves.toBeUndefined();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(
      Array(3).fill('DELETE https://api.test/me'),
    );
  });

  it('deletes a club with DELETE /clubs/{id}, refused with plan_active while its plan bills', async () => {
    const { api, calls } = client([
      { status: 409, body: { error: { code: 'plan_active', message: 'm' } } },
      { status: 204 },
    ]);
    await expect(api.deleteClub(CLUB)).rejects.toMatchObject({ code: 'plan_active', status: 409 });
    await expect(api.deleteClub(CLUB)).resolves.toBeUndefined();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(
      Array(2).fill(`DELETE https://api.test/clubs/${CLUB}`),
    );
  });
});

describe('club API client', () => {
  it("saves the club's property line with PATCH, and refuses a line that crosses itself", async () => {
    const boundary = SAMPLE_PROPERTY.boundary;
    const club = { id: CLUB, name: 'Oak', boundary, region: 'US', overdueGraceMinutes: 30 };
    const { api, calls } = client([
      { status: 200, body: { ...club, createdAt: ISO, updatedAt: ISO } },
    ]);
    expect((await api.updateClub(CLUB, { boundary })).boundary).toEqual(boundary);
    expect(calls[0]).toMatchObject({
      method: 'PATCH',
      url: `https://api.test/clubs/${CLUB}`,
      body: { boundary },
    });
    const bowTie = propertyLinePolygon([
      [-90, 40],
      [-89.99, 40.01],
      [-89.99, 40],
      [-90, 40.01],
    ]);
    await expect(api.updateClub(CLUB, { boundary: bowTie })).rejects.toThrow(
      PROPERTY_LINE_PROBLEMS.crosses,
    );
    expect(calls).toHaveLength(1);
  });
});
