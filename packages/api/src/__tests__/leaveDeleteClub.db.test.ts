// Leave club (DELETE /clubs/{id}/members/{own id}) and Delete club (DELETE /clubs/{id}) over HTTP:
// status codes, the refusals' error bodies and the audit line. What goes and who may is
// club-data's leave-and-delete-club.db.test.ts.
import { World } from '@huntclub/club-data/testing';
import { API_PATHS, apiPath } from '@huntclub/shared';
import { createClubApi } from '../clubApi';
import { plainDeps } from '../testing/deps';
import { TestUserPool } from '../testing/jwt';
import { callApi } from '../testing/requests';
import { loggedEvents } from '../testing/logs';

let w: World;
const pool = new TestUserPool();
let logs: string[];

const call = (method: string, path: string, who: string) =>
  callApi(createClubApi(plainDeps(w.data, pool)), method, path, {
    token: pool.accessToken(w.user(who)),
  });
const leave = (club: string, who: string) =>
  call('DELETE', apiPath(API_PATHS.member, { clubId: w.club(club), userId: w.user(who) }), who);
const deleteClub = (club: string, who: string) =>
  call('DELETE', apiPath(API_PATHS.club, { clubId: w.club(club) }), who);

beforeAll(async () => {
  w = await World.seedTwoClubs();
});
afterAll(() => w.destroy());
beforeEach(() => {
  logs = [];
  jest.spyOn(console, 'log').mockImplementation((line: string) => void logs.push(line));
});

describe('Leave club', () => {
  it('a member leaves: 204, and the club no longer lists them', async () => {
    expect(await leave('Oak Ridge', 'max')).toEqual({ status: 204, body: undefined });
    expect((await call('GET', API_PATHS.myClubs, 'max')).body).toEqual([]);
  });

  it('the only admin, with others on the roster: 409 sole_admin naming the club', async () => {
    expect(await leave('Oak Ridge', 'ada')).toEqual({
      status: 409,
      body: {
        error: {
          code: 'sole_admin',
          message: expect.any(String),
          clubs: [{ id: w.club('Oak Ridge'), name: 'Oak Ridge', livePlan: true }],
        },
      },
    });
  });

  it('the only one in the club: 409 last_admin', async () => {
    await w.provisionClub('Solo Camp', 'sol');
    expect(await leave('Solo Camp', 'sol')).toMatchObject({
      status: 409,
      body: { error: { code: 'last_admin' } },
    });
  });
});

describe('Delete club', () => {
  it('a member may not: 403', async () => {
    expect(await deleteClub('Oak Ridge', 'gus')).toMatchObject({
      status: 403,
      body: { error: { code: 'forbidden' } },
    });
  });

  it('while its plan still bills: 409 plan_active, and the club stays', async () => {
    expect(await deleteClub('Oak Ridge', 'ada')).toMatchObject({
      status: 409,
      body: { error: { code: 'plan_active' } },
    });
    expect(
      (await call('GET', apiPath(API_PATHS.club, { clubId: w.club('Oak Ridge') }), 'ada')).status,
    ).toBe(200);
  });

  it('with no plan on: 204, gone for its admin, audited by the club id alone', async () => {
    await w.addMember('Solo Camp', 'sid');
    expect(await deleteClub('Solo Camp', 'sol')).toEqual({ status: 204, body: undefined });
    expect((await call('GET', API_PATHS.myClubs, 'sol')).body).toEqual([]);
    expect((await call('GET', API_PATHS.myClubs, 'sid')).body).toEqual([]);
    const line = loggedEvents(logs).find((l) => l.msg === 'club_deleted');
    expect(line).toEqual({ level: 'info', msg: 'club_deleted', club: w.club('Solo Camp') });
    expect(logs.join('\n')).not.toContain(w.user('sol'));
  });

  it('asked again once it is gone: 403', async () => {
    expect((await deleteClub('Solo Camp', 'sol')).status).toBe(403);
  });
});
