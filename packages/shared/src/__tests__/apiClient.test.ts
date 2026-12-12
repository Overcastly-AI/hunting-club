import { createClubApiClient, ClubApiRequestError } from '../apiClient';
import { REQUEST_TIMEOUT_MS } from '../http';
import { apiPath, API_PATHS } from '../apiPaths';
import {
  clubPlanState,
  entitlementFor,
  ENTITLEMENT_GRACE_DAYS,
  hasClubFeatures,
} from '../entitlement';
import { DOWNLOAD_LIMITS } from '../maps';
import { ZONE_SHAPE_PROBLEMS, PROPERTY_LINE_PROBLEMS, propertyLinePolygon } from '../propertyLine';
import { SAMPLE_PROPERTY } from '../sample';
import { DATE_PROBLEMS, HARVEST_CLOCK_SKEW_MS } from '../dateBounds';
import { DAY_MS, HOUR_MS } from '../time';
import { scriptedFetch } from './fakeFetch';

const CLUB = '00000000-0000-4000-8000-000000000001';
const ISO = '2026-11-26T00:00:00.000Z';
const stand = {
  id: '00000000-0000-4000-8000-000000000002',
  clubId: CLUB,
  meshId: 1,
  name: 'Oak',
  type: 'ladder' as const,
  lat: 40,
  lon: -90,
  active: true,
  createdAt: ISO,
  updatedAt: ISO,
};

function client(
  responses: { status: number; body?: unknown }[],
  token = 'tok',
  refresh?: () => Promise<boolean>,
) {
  const f = scriptedFetch(responses);
  return {
    ...f,
    api: createClubApiClient({
      baseUrl: 'https://api.test',
      fetch: f.fetch,
      accessToken: async () => token,
      ...(refresh ? { refresh } : {}),
    }),
  };
}

describe('apiPath', () => {
  it('fills and encodes parameters, and refuses missing ones', () => {
    expect(apiPath(API_PATHS.stand, { clubId: CLUB, id: 'a/b' })).toBe(
      `/clubs/${CLUB}/stands/a%2Fb`,
    );
    expect(() => apiPath(API_PATHS.stand, { clubId: CLUB })).toThrow('missing path parameter id');
  });
});

describe('club API client', () => {
  it('sends the bearer token to the shared path and parses with the shared schema', async () => {
    const { api, calls } = client([{ status: 200, body: [stand] }]);
    expect(await api.listStands(CLUB)).toEqual([stand]);
    expect(calls[0]).toMatchObject({
      url: `https://api.test/clubs/${CLUB}/stands`,
      method: 'GET',
      headers: { authorization: 'Bearer tok' },
    });
  });

  it('asks the operator routes, the next page by its cursor', async () => {
    const message = {
      id: 'm1',
      name: 'Sam',
      email: 'sam@example.com',
      message: 'Hi',
      createdAt: ISO,
    };
    const { api, calls } = client([
      { status: 200, body: { operator: true } },
      { status: 200, body: { messages: [message], next: 'abc_-1' } },
      { status: 200, body: { messages: [] } },
    ]);
    expect(await api.getOperatorStatus()).toEqual({ operator: true });
    expect(await api.listContactMessages()).toEqual({ messages: [message], next: 'abc_-1' });
    expect(await api.listContactMessages('abc_-1')).toEqual({ messages: [] });
    expect(calls.map((c) => c.url)).toEqual([
      'https://api.test/operator/me',
      'https://api.test/operator/contact-messages',
      'https://api.test/operator/contact-messages?cursor=abc_-1',
    ]);
  });

  it('turns the error shape into ClubApiRequestError with the server code', async () => {
    const { api } = client([
      { status: 403, body: { error: { code: 'forbidden', message: 'forbidden' } } },
    ]);
    await expect(api.getClub(CLUB)).rejects.toMatchObject({ code: 'forbidden', status: 403 });
  });

  it('refreshes once on 401 and retries', async () => {
    const refresh = jest.fn(async () => true);
    const { api, calls } = client(
      [
        { status: 401, body: { error: { code: 'not_authenticated', message: '' } } },
        { status: 200, body: [stand] },
      ],
      'tok',
      refresh,
    );
    expect(await api.listStands(CLUB)).toHaveLength(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(2);
  });

  it('reports no connection as network, and a malformed body as bad_response', async () => {
    await expect(client([]).api.listPlans()).rejects.toMatchObject({ code: 'network' });
    await expect(
      client([{ status: 200, body: [{ nope: 1 }] }]).api.listStands(CLUB),
    ).rejects.toBeInstanceOf(ClubApiRequestError);
  });

  it('gives up on a request with no answer in time as no connection, and aborts it', async () => {
    const never = new Promise<never>(() => undefined);
    let signal: AbortSignal | undefined;
    const silent = createClubApiClient({
      baseUrl: 'https://api.test',
      fetch: async (_url, init) => {
        signal = init.signal;
        return never;
      },
      accessToken: async () => 'tok',
      timeoutMs: 10,
    });
    await expect(silent.listStands(CLUB)).rejects.toMatchObject({ code: 'network', status: 0 });
    expect(signal?.aborted).toBe(true);
    // An answer whose body never finishes arriving is no answer either.
    const stalled = createClubApiClient({
      baseUrl: 'https://api.test',
      fetch: async () => ({ status: 200, text: () => never }),
      accessToken: async () => 'tok',
      timeoutMs: 10,
    });
    await expect(stalled.listStands(CLUB)).rejects.toMatchObject({ code: 'network' });
    expect(REQUEST_TIMEOUT_MS).toBeGreaterThan(0);
  });

  it('reads a captive portal or proxy page (not the API) as bad_response, never a server code', async () => {
    const portal = createClubApiClient({
      baseUrl: 'https://api.test',
      fetch: async () => ({ status: 403, text: async () => '<html>Sign in to Wi-Fi</html>' }),
      accessToken: async () => 'tok',
    });
    await expect(portal.listStands(CLUB)).rejects.toMatchObject({
      code: 'bad_response',
      status: 403,
    });
  });

  it('creates a club and an invite with POSTs to the shared paths', async () => {
    const club = {
      id: CLUB,
      name: 'Pine Hollow',
      region: 'US',
      overdueGraceMinutes: 30,
      createdAt: ISO,
      updatedAt: ISO,
    };
    const invite = {
      id: '00000000-0000-4000-8000-000000000003',
      clubId: CLUB,
      token: 'ab'.repeat(32),
      role: 'member',
      maxUses: 1,
      uses: 0,
      expiresAt: ISO,
      createdAt: ISO,
      updatedAt: ISO,
    };
    const { api, calls } = client([
      { status: 201, body: club },
      { status: 201, body: invite },
    ]);
    const request = {
      club: { name: 'Pine Hollow' },
      admin: { displayName: 'Pat Lane', initials: 'PL' },
    };
    expect(await api.createClub(request)).toEqual(club);
    expect(
      await api.createInvite(CLUB, { role: 'member', maxUses: 1, expiresAt: ISO }),
    ).toMatchObject({ token: invite.token });
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['POST', 'https://api.test/clubs'],
      ['POST', `https://api.test/clubs/${CLUB}/invites`],
    ]);
    expect(calls[0]!.body).toMatchObject(request);
  });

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

  it('places, moves and removes stands and zones at the shared paths, checked first', async () => {
    const zone = {
      id: '00000000-0000-4000-8000-000000000003',
      clubId: CLUB,
      meshId: 1,
      name: 'North',
      boundary: SAMPLE_PROPERTY.zones.north.boundary,
      active: true,
      createdAt: ISO,
      updatedAt: ISO,
    };
    const { api, calls } = client([
      { status: 201, body: stand },
      { status: 200, body: { ...stand, name: 'Big Oak' } },
      { status: 204 },
      { status: 201, body: zone },
      { status: 200, body: zone },
      { status: 204 },
    ]);
    const { lat, lon, type } = stand;
    expect(await api.createStand(CLUB, { name: 'Oak', type: 'ladder', lat, lon })).toEqual(stand);
    expect((await api.updateStand(CLUB, stand.id, { name: 'Big Oak' })).name).toBe('Big Oak');
    expect(await api.deleteStand(CLUB, stand.id)).toBeUndefined();
    expect(await api.createZone(CLUB, { name: 'North', boundary: zone.boundary })).toEqual(zone);
    await api.updateZone(CLUB, zone.id, { name: 'North' });
    await api.deleteZone(CLUB, zone.id);
    expect(calls.map((c) => `${c.method} ${c.url.replace('https://api.test', '')}`)).toEqual([
      `POST /clubs/${CLUB}/stands`,
      `PATCH /clubs/${CLUB}/stands/${stand.id}`,
      `DELETE /clubs/${CLUB}/stands/${stand.id}`,
      `POST /clubs/${CLUB}/zones`,
      `PATCH /clubs/${CLUB}/zones/${zone.id}`,
      `DELETE /clubs/${CLUB}/zones/${zone.id}`,
    ]);
    expect(calls[0]!.body).toEqual({ name: 'Oak', type, lat, lon, active: true });
    // Refused before sending: a blank stand name, a zone that crosses itself.
    await expect(api.createStand(CLUB, { name: ' ', type, lat, lon })).rejects.toThrow();
    const bowTie = propertyLinePolygon([
      [-90, 40],
      [-89.99, 40.01],
      [-89.99, 40],
      [-90, 40.01],
    ]);
    await expect(api.createZone(CLUB, { name: 'X', boundary: bowTie })).rejects.toThrow(
      ZONE_SHAPE_PROBLEMS.crosses,
    );
    expect(calls).toHaveLength(6);
  });

  it("shares a hunter's harvest with POST under the phone's id, and edits it with PATCH", async () => {
    const id = '00000000-0000-4000-8000-000000000004';
    const harvestedAt = new Date(Date.now() - HOUR_MS).toISOString();
    const harvest = {
      id,
      clubId: CLUB,
      userId: '00000000-0000-4000-8000-0000000000aa',
      species: 'Deer',
      sex: 'male' as const,
      shared: true,
      harvestedAt,
      createdAt: ISO,
      updatedAt: ISO,
    };
    const { api, calls } = client([
      { status: 201, body: harvest },
      { status: 200, body: { ...harvest, shared: false } },
    ]);
    expect(
      await api.createHarvest(CLUB, { id, species: ' Deer ', sex: 'male', harvestedAt }),
    ).toEqual(harvest);
    expect((await api.updateHarvest(CLUB, id, { shared: false })).shared).toBe(false);
    expect(calls.map((c) => `${c.method} ${c.url.replace('https://api.test', '')}`)).toEqual([
      `POST /clubs/${CLUB}/harvests`,
      `PATCH /clubs/${CLUB}/harvests/${id}`,
    ]);
    // The shared rule's defaults and trimming, and the phone's id so a resend is the same one.
    expect(calls[0]!.body).toEqual({ id, species: 'Deer', sex: 'male', shared: true, harvestedAt });
    // A phone clock a little ahead is allowed (HARVEST_CLOCK_SKEW_MS); a day and more is not.
    const aheadOk = new Date(Date.now() + HOUR_MS).toISOString();
    const { api: again, calls: sent } = client([{ status: 201, body: harvest }]);
    await again.createHarvest(CLUB, { id, species: 'Deer', harvestedAt: aheadOk });
    expect(sent).toHaveLength(1);
    const tooFar = new Date(Date.now() + HARVEST_CLOCK_SKEW_MS + HOUR_MS).toISOString();
    await expect(api.createHarvest(CLUB, { species: 'Deer', harvestedAt: tooFar })).rejects.toThrow(
      DATE_PROBLEMS.harvestAhead,
    );
    await expect(api.createHarvest(CLUB, { species: ' ', harvestedAt })).rejects.toThrow();
    expect(calls).toHaveLength(2);
  });

  it('looks up a street address for the club with GET ?q= and keeps only {label, lat, lon}', async () => {
    const found = { label: '2101 6TH ST, TUSCALOOSA, AL, 35401', lat: 33.21, lon: -87.564 };
    const { api, calls } = client([{ status: 200, body: { results: [found] } }]);
    expect(await api.geocodeAddress(CLUB, '2101 6th St Tuscaloosa')).toEqual([found]);
    expect(calls[0]).toMatchObject({
      url: `https://api.test/clubs/${CLUB}/geocode?q=2101+6th+St+Tuscaloosa`,
      method: 'GET',
      headers: { authorization: 'Bearer tok' },
    });
    const bad = client([{ status: 200, body: { results: [{ label: 'x', lat: 200, lon: 0 }] } }]);
    await expect(bad.api.geocodeAddress(CLUB, '1 Main St')).rejects.toMatchObject({
      code: 'bad_response',
    });
  });

  it("resets the club key with PUT to the secret path, and refuses a key that isn't 32 bytes", async () => {
    const channelKey = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
    const secret = { clubId: CLUB, channelKey, keyVersion: 2, createdAt: ISO, updatedAt: ISO };
    const { api, calls } = client([{ status: 200, body: secret }]);
    expect(await api.resetClubKey(CLUB, { channelKey })).toEqual(secret);
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['PUT', `https://api.test${apiPath(API_PATHS.secret, { clubId: CLUB })}`],
    ]);
    expect(calls[0]!.body).toEqual({ channelKey });
    const short = btoa(String.fromCharCode(...new Uint8Array(16)));
    await expect(api.resetClubKey(CLUB, { channelKey: short })).rejects.toThrow();
    expect(calls).toHaveLength(1);
  });

  it('validates the redeem request before sending it', async () => {
    const { api, calls } = client([]);
    await expect(
      api.redeemInvite({ token: 'short', displayName: 'A', initials: 'A' }),
    ).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
});

describe('entitlementFor', () => {
  it('opens features until paid-through plus the grace period for entitled statuses', () => {
    const e = entitlementFor(CLUB, { status: 'past_due', paidThrough: ISO });
    expect(Date.parse(e.featuresUntil!) - Date.parse(ISO)).toBe(ENTITLEMENT_GRACE_DAYS * DAY_MS);
  });

  it('keeps features closed when canceled or without a subscription', () => {
    expect(
      entitlementFor(CLUB, { status: 'canceled', paidThrough: ISO }).featuresUntil,
    ).toBeUndefined();
    expect(entitlementFor(CLUB, undefined)).toEqual({ clubId: CLUB });
  });
});

describe('hasClubFeatures', () => {
  it('is closed without an entitlement or a featuresUntil date', () => {
    expect(hasClubFeatures(null, 0)).toBe(false);
    expect(hasClubFeatures({}, 0)).toBe(false);
    expect(hasClubFeatures(entitlementFor(CLUB, undefined), 0)).toBe(false);
  });

  it('is open until featuresUntil (ISO from the API or epoch ms on a phone), then freezes', () => {
    const until = Date.parse(ISO);
    for (const featuresUntil of [ISO, until]) {
      expect(hasClubFeatures({ featuresUntil }, until - 1)).toBe(true);
      expect(hasClubFeatures({ featuresUntil }, new Date(until))).toBe(false);
    }
  });
});

describe('clubPlanState', () => {
  const until = Date.parse(ISO) + ENTITLEMENT_GRACE_DAYS * DAY_MS;

  it('is none before the club ever checked out (the trial is on offer)', () => {
    expect(clubPlanState(null, 0)).toBe('none');
    expect(clubPlanState(undefined, 0)).toBe('none');
  });

  it('is open exactly while the entitlement opens club features, then lapsed', () => {
    for (const status of ['trialing', 'active', 'past_due'] as const) {
      const sub = { status, paidThrough: ISO };
      expect(clubPlanState(sub, until - 1)).toBe('open');
      expect(hasClubFeatures(entitlementFor(CLUB, sub), until - 1)).toBe(true);
      expect(clubPlanState(sub, until)).toBe('lapsed');
    }
    expect(clubPlanState({ status: 'canceled', paidThrough: ISO }, 0)).toBe('lapsed');
  });
});

describe('map packs', () => {
  it('requests a pack with the defaults filled in and parses the 202 answer', async () => {
    const answer = { packId: '00000000-0000-4000-8000-000000000003', tiles: 120, bytes: 4_000_000 };
    const { api, calls } = client([{ status: 202, body: answer }]);
    expect(await api.requestMapPack(CLUB, { basemap: 'topo' })).toEqual(answer);
    expect(calls[0]).toMatchObject({
      url: `https://api.test/clubs/${CLUB}/map-packs`,
      method: 'POST',
    });
    expect(calls[0]!.body).toEqual({
      basemap: 'topo',
      minZoom: DOWNLOAD_LIMITS.minZoom,
      maxZoom: DOWNLOAD_LIMITS.maxZoom,
    });
  });

  it('refuses a bad request before calling the server', async () => {
    const { api, calls } = client([]);
    await expect(
      api.requestMapPack(CLUB, { basemap: 'topo', minZoom: 15, maxZoom: 9 }),
    ).rejects.toThrow('minZoom must not exceed maxZoom');
    expect(calls).toHaveLength(0);
  });
});
