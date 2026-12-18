import { createClubApiClient, ClubApiRequestError } from '../apiClient';
import { REQUEST_TIMEOUT_MS } from '../http';
import { apiPath, API_PATHS } from '../apiPaths';

import { CLUB, ISO, client, stand } from '../../testing/apiClientFixtures';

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
});

describe('club API client', () => {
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
});

describe('club API client', () => {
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
});

describe('club API client', () => {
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
});
