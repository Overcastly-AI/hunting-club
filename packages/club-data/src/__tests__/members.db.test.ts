// Port of supabase/tests/database/20_club_members.test.sql: the roster, the
// profile/role guard and the keep-one-admin rule.
import { APP_FEATURE_LEVEL, DATE_PROBLEMS, GUEST_PASS_DAYS_MAX } from '@huntclub/shared';
import { ANONYMOUS, SERVICE } from '../index';
import { World, expectCode, profile, refusal } from '../testing/world';

let w: World;
beforeAll(async () => {
  w = await World.seedTwoClubs();
});
afterAll(() => w.destroy());

const oak = () => w.club('Oak Ridge');
const names = async (actor = SERVICE) =>
  (await w.data.listMembers(actor, oak())).map((m) => m.displayName).sort();
const newbie = () => ({ userId: w.user('newbie'), ...profile('newbie') });

it("a member reads their club's roster only", async () => {
  expect(await names(w.as('max'))).toEqual(['ada', 'eve', 'gus', 'max']);
  await expectCode(w.data.listMembers(w.as('max'), w.club('Pine Hollow')), 'forbidden');
});

it('a member cannot add members', async () => {
  await expectCode(w.data.addMember(w.as('max'), oak(), newbie()), 'forbidden');
});

it('a member edits their own name and radio', async () => {
  const me = await w.data.updateMemberProfile(w.as('max'), oak(), w.user('max'), {
    displayName: 'Maxine',
    nodeId: 305419896,
  });
  expect(me).toMatchObject({ displayName: 'Maxine', nodeId: 305419896, role: 'member' });
});

describe("a member's app level (what their app can do)", () => {
  const level = async (who: string) =>
    (await w.data.listMembers(SERVICE, oak())).find((m) => m.userId === w.user(who))?.appLevel;

  it("only the member's own app reports it, and only upwards", async () => {
    await w.data.updateMemberProfile(w.as('gus'), oak(), w.user('gus'), {
      appLevel: APP_FEATURE_LEVEL,
    });
    expect(await level('gus')).toBe(APP_FEATURE_LEVEL);
    // A lower level keeps the saved one; the rest of the edit goes through.
    const after = await w.data.updateMemberProfile(w.as('gus'), oak(), w.user('gus'), {
      appLevel: 0,
      displayName: 'Gus',
    });
    expect(after).toMatchObject({ appLevel: APP_FEATURE_LEVEL, displayName: 'Gus' });
    await w.data.updateMemberProfile(w.as('gus'), oak(), w.user('gus'), { displayName: 'gus' });
  });

  it('an admin cannot set it, through the profile or when adding someone', async () => {
    await expectCode(
      w.data.updateMemberProfile(w.as('ada'), oak(), w.user('max'), { appLevel: 5 }),
      'forbidden',
    );
    expect(await level('max')).toBeUndefined();
    await expectCode(
      w.data.addMember(w.as('ada'), oak(), { ...newbie(), appLevel: 5 } as never),
      'invalid',
    );
    expect(await names()).not.toContain('newbie');
  });
});

it('a member cannot promote themselves', async () => {
  await expectCode(
    w.data.setMemberAccess(w.as('max'), oak(), w.user('max'), { role: 'admin' }),
    'forbidden',
  );
  await expectCode(
    w.data.updateMemberProfile(w.as('max'), oak(), w.user('max'), {
      role: 'admin',
    } as never),
    'invalid',
  );
});

it('a member cannot edit someone else', async () => {
  await expectCode(
    w.data.updateMemberProfile(w.as('max'), oak(), w.user('ada'), { displayName: 'Hacked' }),
    'forbidden',
  );
});

it('a member cannot remove someone else', async () => {
  await expectCode(w.data.removeMember(w.as('max'), oak(), w.user('gus')), 'forbidden');
  expect(await names()).toContain('gus');
});

it('a guest with a valid pass reads the roster', async () => {
  expect(await w.data.listMembers(w.as('gus'), oak())).toHaveLength(4);
});

it('an expired guest reads nothing', async () => {
  await expectCode(w.data.listMembers(w.as('eve'), oak()), 'forbidden');
});

it("another club's admin cannot read this roster", async () => {
  await expectCode(w.data.listMembers(w.as('pat'), oak()), 'forbidden');
});

it("another club's admin cannot add members here", async () => {
  await expectCode(w.data.addMember(w.as('pat'), oak(), newbie()), 'forbidden');
});

it('an admin adds a member', async () => {
  const added = await w.data.addMember(w.as('ada'), oak(), newbie());
  expect(added.role).toBe('member');
});

it('an admin promotes a member', async () => {
  const promoted = await w.data.setMemberAccess(w.as('ada'), oak(), w.user('newbie'), {
    role: 'admin',
  });
  expect(promoted.role).toBe('admin');
});

it('an admin can step down while another admin remains', async () => {
  const ada = await w.data.setMemberAccess(w.as('ada'), oak(), w.user('ada'), { role: 'member' });
  expect(ada.role).toBe('member');
});

it('the last admin cannot step down', async () => {
  await expectCode(
    w.data.setMemberAccess(w.as('newbie'), oak(), w.user('newbie'), { role: 'member' }),
    'last_admin',
  );
});

it('the last admin cannot leave while others are on the roster', async () => {
  await expectCode(w.data.removeMember(w.as('newbie'), oak(), w.user('newbie')), 'sole_admin');
  expect(await names()).toContain('newbie');
});

it('a member can leave the club', async () => {
  await w.data.removeMember(w.as('max'), oak(), w.user('max'));
  expect(await names()).not.toContain('Maxine');
});

it('anonymous users cannot read rosters', async () => {
  await expectCode(w.data.listMembers(ANONYMOUS, oak()), 'not_authenticated');
});

describe('a guest pass ends at most a year ahead (stored ones read as they are)', () => {
  // A world of its own: the tests above change who is an admin.
  let g: World;
  beforeAll(async () => {
    g = await World.seedTwoClubs();
  });
  afterAll(() => g.destroy());
  const club = () => g.club('Oak Ridge');
  const tooLong = { code: 'invalid', message: DATE_PROBLEMS.guestPassTooLong };
  const gus = async () =>
    (await g.data.listMembers(SERVICE, club())).find((m) => m.userId === g.user('gus'))!;

  it('an admin may set or add one up to a year ahead, and no later', async () => {
    const before = (await gus()).expiresAt;
    const late = g.clock.inDays(GUEST_PASS_DAYS_MAX + 1);
    expect(
      await refusal(
        g.data.setMemberAccess(g.as('ada'), club(), g.user('gus'), {
          role: 'guest',
          expiresAt: late,
        }),
      ),
    ).toEqual(tooLong);
    expect(
      await refusal(
        g.data.addMember(g.as('ada'), club(), {
          userId: g.user('cal'),
          ...profile('cal'),
          role: 'guest',
          expiresAt: late,
        }),
      ),
    ).toEqual(tooLong);
    expect((await gus()).expiresAt).toBe(before);
    const year = g.clock.inDays(GUEST_PASS_DAYS_MAX);
    const set = await g.data.setMemberAccess(g.as('ada'), club(), g.user('gus'), {
      role: 'guest',
      expiresAt: year,
    });
    expect(set.expiresAt).toBe(year);
  });

  it('a guest pass stored further ahead is still read', async () => {
    await g.storeMemberFields(club(), g.user('gus'), { expiresAt: '2099-01-01T00:00:00.000Z' });
    expect((await gus()).expiresAt).toBe('2099-01-01T00:00:00.000Z');
    // Gus still reads the club as a member of it.
    expect((await g.data.listMembers(g.as('gus'), club())).length).toBeGreaterThan(0);
  });
});
