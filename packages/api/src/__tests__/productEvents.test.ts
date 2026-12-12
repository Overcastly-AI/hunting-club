// Product events in the club API (no database): which requests record activity, the user pool
// lookup for account_created, and the SSM reads and wiring of the userHash key and the internal
// accounts.
import {
  AdminGetUserCommand,
  InternalErrorException,
  UserNotFoundException,
} from '@aws-sdk/client-cognito-identity-provider';
import { GetParameterCommand, ParameterNotFound, SSMClient } from '@aws-sdk/client-ssm';
import { type ClubData, ClubDataError, userActor } from '@huntclub/club-data';
import { API_PATHS, apiPath } from '@huntclub/shared';
import { cognitoProfiles } from '../clients';
import { createClubApi } from '../clubApi';
import { productEventsFromParameters, USER_KEY_MIN_LENGTH } from '../productEvents';
import { readOptionalParameter, readOptionalSecureParameter } from '../secrets';
import { UNIT_USER, unitDeps } from '../testing/deps';
import { callApi } from '../testing/requests';

const CLUB = '00000000-0000-4000-8000-000000000001';
const SUB = '0f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b';
const KEY = 'k'.repeat(USER_KEY_MIN_LENGTH);

/** Silences console.log in each test of the describe; `logged()` is what was written. */
function quietLog() {
  let log: jest.SpyInstance | undefined;
  beforeEach(() => {
    log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => log?.mockRestore());
  return () => log!.mock.calls.flat().join('\n');
}

const params = {
  userKeyParam: '/hunt-club-mesh/dev/event-user-key',
  internalAccountsParam: '/i',
};
const readers = (secure: (name: string) => Promise<string | undefined>, plain = secure) => ({
  secure: jest.fn(secure),
  plain: jest.fn(plain),
});

describe('club API activity', () => {
  const recordActivity = jest.fn(async () => undefined);
  const data = {
    listPlans: async () => [],
    listMyClubs: async () => [],
    getEntitlement: async () => ({ clubId: CLUB, status: 'none' }),
    getClub: async () => {
      throw new ClubDataError('forbidden');
    },
  } as unknown as ClubData;
  const api = createClubApi(unitDeps(data, { recordActivity }));
  quietLog();
  beforeEach(() => recordActivity.mockClear());

  it('records a signed-in request about a club, with its club', async () => {
    const res = await callApi(api, 'GET', apiPath(API_PATHS.entitlement, { clubId: CLUB }), {
      token: 't',
    });
    expect(res.status).toBe(200);
    expect(recordActivity).toHaveBeenCalledWith(userActor(UNIT_USER), CLUB);
  });

  it('records a signed-in request about no club without one (account_created only)', async () => {
    await callApi(api, 'GET', API_PATHS.myClubs, { token: 't' });
    expect(recordActivity).toHaveBeenCalledWith(userActor(UNIT_USER), undefined);
  });

  it('records nothing for a public, unauthenticated, refused or unknown request', async () => {
    await callApi(api, 'GET', API_PATHS.plans);
    await callApi(api, 'GET', apiPath(API_PATHS.entitlement, { clubId: CLUB }));
    expect(
      (await callApi(api, 'GET', apiPath(API_PATHS.club, { clubId: CLUB }), { token: 't' })).status,
    ).toBe(403);
    await callApi(api, 'GET', '/health', { token: 't' });
    expect(recordActivity).not.toHaveBeenCalled();
  });
});

describe('cognitoProfiles', () => {
  const POOL = 'us-east-1_TestPool1';
  const meta = { $metadata: {}, message: 'from the test' };
  const created = new Date('2026-11-01T08:00:00.000Z');

  it('reads the email and creation date by sub, with AdminGetUser', async () => {
    const send = jest.fn(async (_command: unknown) => ({
      UserAttributes: [
        { Name: 'sub', Value: SUB },
        { Name: 'email', Value: 'hunter+uitest@gmail.com' },
      ],
      UserCreateDate: created,
    }));
    expect(await cognitoProfiles(POOL, { send })(SUB)).toEqual({
      email: 'hunter+uitest@gmail.com',
      createdAt: created.toISOString(),
    });
    const command = send.mock.calls[0]![0] as AdminGetUserCommand;
    expect(command).toBeInstanceOf(AdminGetUserCommand);
    expect(command.input).toEqual({ UserPoolId: POOL, Username: SUB });
  });

  it('answers without an email where the account has none', async () => {
    const send = jest.fn(async () => ({ UserCreateDate: created }));
    expect(await cognitoProfiles(POOL, { send })(SUB)).toEqual({
      createdAt: created.toISOString(),
    });
  });

  it('answers null for a deleted account, and lets any other failure through', async () => {
    const gone = jest.fn(async () => Promise.reject(new UserNotFoundException(meta)));
    expect(await cognitoProfiles(POOL, { send: gone })(SUB)).toBeNull();
    const down = jest.fn(async () => Promise.reject(new InternalErrorException(meta)));
    await expect(cognitoProfiles(POOL, { send: down })(SUB)).rejects.toBeInstanceOf(
      InternalErrorException,
    );
  });
});

describe('productEventsFromParameters: the userHash key', () => {
  const logged = quietLog();

  it('reads the key once (decrypted), and the internal accounts list', async () => {
    const read = readers(
      async () => KEY,
      async () => `${SUB}, ${CLUB}`,
    );
    const events = productEventsFromParameters(params, read)!;
    expect(Buffer.from((await events.userKey())!).toString()).toBe(KEY);
    await events.userKey();
    expect(read.secure).toHaveBeenCalledTimes(1);
    expect(read.secure).toHaveBeenCalledWith(params.userKeyParam);
    expect([...(await events.internalAccounts())]).toEqual([SUB, CLUB]);
    expect(read.plain).toHaveBeenCalledWith('/i');
    expect(events.userProfile).toBeUndefined();
  });

  it('records nothing with no key set, or one too short (logged, never the key)', async () => {
    expect(
      await productEventsFromParameters(
        params,
        readers(async () => undefined),
      )!.userKey(),
    ).toBeUndefined();
    const short = 's'.repeat(USER_KEY_MIN_LENGTH - 1);
    expect(
      await productEventsFromParameters(
        params,
        readers(async () => short),
      )!.userKey(),
    ).toBeUndefined();
    expect(logged()).toContain('event_user_key_too_short');
    expect(logged()).not.toContain(short);
  });

  it('lets a failed key read through (Delete account is then sent again), and tries again', async () => {
    const denied = Object.assign(new Error('denied'), { name: 'AccessDenied' });
    const secure = jest
      .fn<Promise<string | undefined>, [string]>()
      .mockRejectedValueOnce(denied)
      .mockResolvedValueOnce(KEY);
    const events = productEventsFromParameters(params, { secure, plain: async () => undefined })!;
    await expect(events.userKey()).rejects.toBe(denied);
    expect(await events.userKey()).toBeDefined();
  });
});

describe('productEventsFromParameters: the internal list and failures', () => {
  const logged = quietLog();

  it('is off where no key parameter is named', () => {
    expect(productEventsFromParameters({ ...params, userKeyParam: '' })).toBeUndefined();
  });

  it('logs a failed recording by the error’s name only, and an unread list as nobody', async () => {
    const userProfile = jest.fn();
    const events = productEventsFromParameters(
      { ...params, userProfile },
      readers(
        async () => KEY,
        () => Promise.reject(Object.assign(new Error(SUB), { name: 'Throttled' })),
      ),
    )!;
    expect(events.userProfile).toBe(userProfile);
    expect((await events.internalAccounts()).size).toBe(0);
    events.onError(Object.assign(new Error(`user ${SUB}`), { name: 'ValidationException' }));
    expect(logged()).toContain('internal_list_unread');
    expect(logged()).toContain('product_event_unrecorded');
    expect(logged()).toContain('ValidationException');
    expect(logged()).not.toContain(SUB);
  });
});

describe('optional SSM parameters', () => {
  const missing = new ParameterNotFound({ $metadata: {}, message: 'from the test' });
  let send: jest.SpyInstance;
  beforeEach(() => {
    send = jest.spyOn(SSMClient.prototype, 'send');
  });
  afterEach(() => send.mockRestore());
  const asked = () => (send.mock.calls[0]![0] as GetParameterCommand).input;

  it('reads the key decrypted, and the lists plain', async () => {
    send.mockResolvedValue({ Parameter: { Value: KEY } });
    expect(await readOptionalSecureParameter('/k')).toBe(KEY);
    expect(asked()).toEqual({ Name: '/k', WithDecryption: true });
    send.mockClear();
    await readOptionalParameter('/i');
    expect(asked()).toEqual({ Name: '/i', WithDecryption: false });
  });

  it('answers undefined for a parameter not set, and lets other failures through', async () => {
    send.mockRejectedValueOnce(missing);
    expect(await readOptionalSecureParameter('/k')).toBeUndefined();
    const denied = new Error('AccessDenied');
    send.mockRejectedValueOnce(denied);
    await expect(readOptionalSecureParameter('/k')).rejects.toBe(denied);
  });
});
