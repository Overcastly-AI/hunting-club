// DELETE /me over HTTP (App Store 5.1.1(v)): the account's club data, then its sign-in, a 409
// naming the clubs that still need it as their admin, and an audit line with no personal data.
// What goes and what stays is club-data's account.db.test.ts.
import { keyHash } from '@huntclub/club-data';
import { World } from '@huntclub/club-data/testing';
import { API_PATHS, type ApiErrorBody } from '@huntclub/shared';
import { cognitoVerifier } from '../auth';
import type { StripeApi } from '../billing';
import { createClubApi, type ClubApiDeps } from '../clubApi';
import { TEST_POOL, TestUserPool } from '../testing/jwt';
import { callApi } from '../testing/requests';

let w: World;
const pool = new TestUserPool();
const deleteUser = jest.fn(async (_userId: string) => undefined);
let logs: string[];

/** The club API with no user pool wired (no Stripe needed here). */
const unwired = (): ClubApiDeps => ({
  data: w.data,
  verifier: cognitoVerifier(TEST_POOL, pool.jwks),
  stripe: async () => ({}) as StripeApi,
  checkout: { prices: {}, successUrl: '', cancelUrl: '', portalReturnUrl: '' },
});
const api = () => createClubApi({ ...unwired(), users: { deleteUser } });
const deleteMe = (who: string, handler = api()) =>
  callApi(handler, 'DELETE', API_PATHS.me, { token: pool.accessToken(w.user(who)) });

beforeAll(async () => {
  w = await World.seedTwoClubs();
});
afterAll(() => w.destroy());
beforeEach(() => {
  deleteUser.mockClear();
  logs = [];
  jest.spyOn(console, 'log').mockImplementation((line: string) => void logs.push(line));
});

it('deletes the club data, then the sign-in, and answers 204', async () => {
  await w.createHarvest('Oak Ridge', 'max', true);
  const res = await deleteMe('max');
  expect(res).toEqual({ status: 204, body: undefined });
  expect(deleteUser).toHaveBeenCalledWith(w.user('max'));
  const roster = await callApi(api(), 'GET', `/clubs/${w.club('Oak Ridge')}/members`, {
    token: pool.accessToken(w.user('ada')),
  });
  expect(roster.body.map((m: { userId: string }) => m.userId)).not.toContain(w.user('max'));
});

it('logs a hash of the account id and counts only: never the id, a name or an email', async () => {
  await deleteMe('gus');
  const line = logs.map((l) => JSON.parse(l)).find((l) => l.msg === 'account_deleted');
  expect(line).toEqual({
    msg: 'account_deleted',
    user: keyHash(w.user('gus')),
    clubsLeft: 1,
    clubsDeleted: 0,
  });
  expect(logs.join('\n')).not.toContain(w.user('gus'));
  expect(logs.join('\n')).not.toMatch(/gus/i);
});

it('sent again (the sign-in already gone), it still answers 204', async () => {
  expect((await deleteMe('gus')).status).toBe(204);
  expect(deleteUser).toHaveBeenCalledTimes(1);
});

it('refuses the only admin of a club with a live plan with 409 sole_admin, naming the club, and keeps the sign-in', async () => {
  const res = await deleteMe('ada');
  expect(res.status).toBe(409);
  const body = res.body as ApiErrorBody;
  expect(body.error.code).toBe('sole_admin');
  expect(body.error.clubs).toEqual([
    { id: w.club('Oak Ridge'), name: 'Oak Ridge', livePlan: true },
  ]);
  expect(deleteUser).not.toHaveBeenCalled();
});

it('a sign-in that could not be deleted is a 500; sent again, it finishes', async () => {
  deleteUser.mockRejectedValueOnce(new Error('cognito down'));
  expect((await deleteMe('nora')).status).toBe(500);
  expect((await deleteMe('nora')).status).toBe(204);
  expect(deleteUser).toHaveBeenCalledTimes(2);
});

it('is not_configured, deleting nothing, until the user pool is wired', async () => {
  const res = await deleteMe('pat', createClubApi(unwired()));
  expect(res.status).toBe(503);
  expect(res.body.error.code).toBe('not_configured');
  const mine = await callApi(api(), 'GET', API_PATHS.myClubs, {
    token: pool.accessToken(w.user('pat')),
  });
  expect(mine.body).toHaveLength(1);
});

it('needs a valid access token', async () => {
  expect((await callApi(api(), 'DELETE', API_PATHS.me)).status).toBe(401);
});
