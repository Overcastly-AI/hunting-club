// Product events over HTTP (product order items 1, 2 and 5): club_active_day at most once per
// account, club and UTC day from any signed-in request about the club; nothing from public,
// unauthenticated or refused requests; and DELETE /me leaves no event row linkable to the
// account. What each event holds is club-data's tests.
import { World } from '@huntclub/club-data/testing';
import { API_PATHS, apiPath, DAY_MS } from '@huntclub/shared';
import { createClubApi } from '../clubApi';
import { plainDeps } from '../testing/deps';
import { TestUserPool } from '../testing/jwt';
import { callApi } from '../testing/requests';

let w: World;
const pool = new TestUserPool();
const api = () =>
  createClubApi({
    ...plainDeps(w.data, pool),
    users: { deleteUser: async (userId) => void w.profiles.set(userId, null) },
  });
const as = (name: string) => ({ token: pool.accessToken(w.user(name)) });
const activeDays = async (name: string) =>
  (await w.eventItemsOf(name)).filter((e) => e.event === 'club_active_day');

beforeEach(async () => {
  w = await World.seedTwoClubs();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(async () => {
  jest.restoreAllMocks();
  await w.destroy();
});

it('records one club_active_day for 20 requests in a day, and a second the next UTC day', async () => {
  const entitlement = apiPath(API_PATHS.entitlement, { clubId: w.club('Oak Ridge') });
  for (let i = 0; i < 20; i++) {
    expect((await callApi(api(), 'GET', entitlement, as('max'))).status).toBe(200);
  }
  expect(await activeDays('max')).toHaveLength(1);
  w.clock.advance(DAY_MS);
  await callApi(api(), 'GET', entitlement, as('max'));
  expect(await activeDays('max')).toHaveLength(2);
  const created = (await w.eventItemsOf('max')).filter((e) => e.event === 'account_created');
  expect(created).toHaveLength(1);
});

it('records nothing for public, unauthenticated or refused requests', async () => {
  const oak = w.club('Oak Ridge');
  await callApi(api(), 'GET', API_PATHS.plans);
  await callApi(api(), 'GET', apiPath(API_PATHS.entitlement, { clubId: oak }));
  // Pat is not in Oak Ridge: refused, so no day there (only the account itself).
  expect(
    (await callApi(api(), 'GET', apiPath(API_PATHS.club, { clubId: oak }), as('pat'))).status,
  ).toBe(403);
  expect(await activeDays('pat')).toEqual([]);
  const today = await w.eventsOn();
  expect(today.filter((e) => e.event === 'club_active_day')).toEqual([]);
});

// Security audit 2026-12-13: a request about a club the caller is not in never counts as a day
// there, so no club's metrics can be padded from outside it.
it('records no club_active_day for a club the caller is not an active member of', async () => {
  const harvests = apiPath(API_PATHS.harvests, { clubId: w.club('Oak Ridge') });
  for (const outsider of ['pat', 'nora', 'eve']) {
    expect((await callApi(api(), 'GET', harvests, as(outsider))).status).toBe(403);
    expect(await activeDays(outsider)).toEqual([]);
  }
});

it('DELETE /me leaves no event row linkable to the account', async () => {
  const oak = w.club('Oak Ridge');
  await callApi(api(), 'GET', apiPath(API_PATHS.entitlement, { clubId: oak }), as('max'));
  await callApi(api(), 'GET', apiPath(API_PATHS.entitlement, { clubId: oak }), as('ada'));
  expect((await w.eventItemsOf('max')).length).toBeGreaterThan(0);
  expect((await callApi(api(), 'DELETE', API_PATHS.me, as('max'))).status).toBe(204);
  // The deleted account's token is still valid for a while: its requests record nothing.
  await callApi(api(), 'GET', API_PATHS.myClubs, as('max'));
  expect(await w.eventItemsOf('max')).toEqual([]);
  expect(JSON.stringify(await w.eventsOn())).not.toContain(w.userHash('max'));
  expect((await w.eventItemsOf('ada')).length).toBeGreaterThan(0);
});
