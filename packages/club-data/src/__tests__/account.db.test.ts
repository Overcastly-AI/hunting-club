// Delete account (App Store 5.1.1(v), DELETE /me): what goes, what stays, who may, and the
// refusal while a club still needs the account as its admin.
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import type { SubscriptionStatus } from '@huntclub/shared';
import { ANONYMOUS, SERVICE, isClubDataError } from '../index';
import { keys, type Key } from '../items';
import { SEAT_ATTRS } from '../repository/seats';
import { World, expectCode, profile } from '../testing/world';

let w: World;
beforeAll(async () => {
  w = await World.seedTwoClubs();
});
afterAll(() => w.destroy());

const oak = () => w.club('Oak Ridge');
const raw = async (key: Key) =>
  (await w.raw.send(new GetCommand({ TableName: w.tableName, Key: key, ConsistentRead: true })))
    .Item;
const deleteAccount = (who: string) => w.data.deleteAccount(w.as(who), w.user(who));
const onRoster = async (clubId: string, who: string) =>
  (await w.data.listMembers(SERVICE, clubId)).some((m) => m.userId === w.user(who));
const seats = async (clubId: string) => {
  const club = await raw(keys.club(clubId));
  return { seats: club?.[SEAT_ATTRS.seats], admins: club?.[SEAT_ATTRS.admins] };
};
/** The sole_admin refusal's clubs, or undefined when the call was not refused so. */
const refusedClubs = (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (e: unknown) => (isClubDataError(e, 'sole_admin') ? e.clubs : undefined),
  );

describe('a member deletes their account', () => {
  let otherHarvest: string;
  beforeAll(async () => {
    await w.addMember('Pine Hollow', 'max');
    await w.createHarvest('Oak Ridge', 'max', true);
    await w.createHarvest('Oak Ridge', 'max', false);
    await w.createHarvest('Pine Hollow', 'max', true);
    otherHarvest = (await w.createHarvest('Oak Ridge', 'ada', true)).id;
  });

  it('leaves every club, with its harvests, and keeps everyone else’s', async () => {
    const before = await seats(oak());
    expect(await deleteAccount('max')).toEqual({ clubsLeft: 2, clubsDeleted: 0 });
    expect(await onRoster(oak(), 'max')).toBe(false);
    expect(await onRoster(w.club('Pine Hollow'), 'max')).toBe(false);
    const left = await w.data.listHarvests(SERVICE, oak());
    expect(left.map((h) => h.id)).toEqual([otherHarvest]);
    expect(await w.data.listHarvests(SERVICE, w.club('Pine Hollow'))).toEqual([]);
    expect(await seats(oak())).toEqual({ seats: Number(before.seats) - 1, admins: before.admins });
    expect(await w.data.listMyClubs(w.as('max'))).toEqual([]);
  });

  it('is idempotent: sent again, it finds nothing and succeeds', async () => {
    expect(await deleteAccount('max')).toEqual({ clubsLeft: 0, clubsDeleted: 0 });
  });

  it('an expired guest pass goes too (no seat moves)', async () => {
    const before = await seats(oak());
    expect(await deleteAccount('eve')).toEqual({ clubsLeft: 1, clubsDeleted: 0 });
    expect(await raw(keys.inClub(oak(), 'member', w.user('eve')))).toBeUndefined();
    expect(await seats(oak())).toEqual(before);
  });
});

describe('an admin with another admin beside them', () => {
  beforeAll(async () => {
    await w.addMember('Oak Ridge', 'cora', 'admin');
  });

  it('their invites, removal record and account record go; the other admin’s invites stay', async () => {
    const mine = await w.data.createInvite(w.as('cora'), oak(), {
      expiresAt: w.clock.inDays(7),
    });
    const theirs = await w.data.createInvite(w.as('ada'), oak(), {
      expiresAt: w.clock.inDays(7),
    });
    // Taken off once before and added back: the old removal record is still kept.
    await w.data.removeMember(w.as('ada'), oak(), w.user('cora'));
    await w.data.addMember(w.as('ada'), oak(), {
      userId: w.user('cora'),
      ...profile('cora'),
      role: 'admin',
    });
    await w.data.createClub(SERVICE, {
      club: { name: 'Cora Camp' },
      admin: { userId: w.user('cora'), ...profile('cora') },
    });
    expect(await raw(keys.user(w.user('cora')))).toBeDefined();
    expect(await raw(keys.removal(oak(), w.user('cora')))).toBeDefined();

    // Cora Camp: only her, no plan, so it goes with her.
    expect(await deleteAccount('cora')).toEqual({ clubsLeft: 1, clubsDeleted: 1 });
    const invites = (await w.data.listInvites(SERVICE, oak())).map((i) => i.id);
    expect(invites).toContain(theirs.id);
    expect(invites).not.toContain(mine.id);
    expect(await raw(keys.removal(oak(), w.user('cora')))).toBeUndefined();
    expect(await raw(keys.user(w.user('cora')))).toBeUndefined();
    expect(await seats(oak())).toMatchObject({ admins: 1 });
  });
});

describe('the only admin of a club', () => {
  const soleAdminOf = async (
    club: string,
    admin: string,
    plan: SubscriptionStatus | 'none',
    members: string[] = [],
  ) => {
    const clubId =
      plan === 'none'
        ? await w.provisionClub(club, admin)
        : await w.createClub(club, admin, { status: plan });
    for (const m of members) await w.addMember(club, m);
    return clubId;
  };

  it.each(['active', 'trialing', 'past_due'] as const)(
    'is refused while the plan is %s, naming the club; nothing is deleted',
    async (status) => {
      // Names take letters, spaces and hyphens (past_due has an underscore).
      const name = `Club ${status.replace('_', ' ')}`;
      const admin = `admin-${status.replace('_', '-')}`;
      const clubId = await soleAdminOf(name, admin, status);
      const clubs = await refusedClubs(deleteAccount(admin));
      expect(clubs).toEqual([{ id: clubId, name, livePlan: true }]);
      expect(await onRoster(clubId, admin)).toBe(true);
    },
  );

  it('is refused while other members hunt there, plan or not, and lists every such club', async () => {
    const lapsed = await soleAdminOf('Lapsed Lease', 'lou', 'canceled', ['mia']);
    const live = await soleAdminOf('Live Lease', 'lou', 'active');
    const clubs = await refusedClubs(deleteAccount('lou'));
    expect(clubs).toEqual(
      expect.arrayContaining([
        { id: lapsed, name: 'Lapsed Lease', livePlan: false },
        { id: live, name: 'Live Lease', livePlan: true },
      ]),
    );
    expect(clubs).toHaveLength(2);
    // Another member: deleting theirs is no problem for the club.
    expect(await deleteAccount('mia')).toEqual({ clubsLeft: 1, clubsDeleted: 0 });
  });

  it('once another member is an admin too, the account goes and the club stays', async () => {
    const clubId = await soleAdminOf('Handed Over', 'hal', 'active', ['ivy']);
    await w.data.setMemberAccess(w.as('hal'), clubId, w.user('ivy'), { role: 'admin' });
    expect(await deleteAccount('hal')).toEqual({ clubsLeft: 1, clubsDeleted: 0 });
    expect(await raw(keys.club(clubId))).toBeDefined();
    expect(await w.data.listMembers(w.as('ivy'), clubId)).toHaveLength(1);
  });

  it('alone with the plan over: the club goes with the account, its billing records stay', async () => {
    const clubId = await soleAdminOf('Solo Camp', 'sol', 'canceled');
    const property = await w.createProperty('Solo Camp', 'Solo Farm');
    await w.readyPack('Solo Camp', property.id);
    await w.createInvite('Solo Camp');
    expect(await deleteAccount('sol')).toEqual({ clubsLeft: 0, clubsDeleted: 1 });
    expect(await raw(keys.club(clubId))).toBeUndefined();
    expect(await raw(keys.inClub(clubId, 'property', property.id))).toBeUndefined();
    expect(await w.data.listInvites(SERVICE, clubId)).toEqual([]);
    expect([...w.packFiles.keys].filter((k) => k.includes(clubId))).toEqual([]);
    expect(await raw(keys.subscription(clubId))).toBeDefined();
  });

  it('a guest whose pass is over does not hold the club: it goes with the admin', async () => {
    const clubId = await soleAdminOf('Guest Camp', 'gil', 'none');
    await w.addMember('Guest Camp', 'gwen', 'guest', w.clock.inDays(-1));
    expect(await deleteAccount('gil')).toEqual({ clubsLeft: 0, clubsDeleted: 1 });
    expect(await raw(keys.club(clubId))).toBeUndefined();
  });
});

describe('who may delete an account', () => {
  it('only the account itself', async () => {
    await expectCode(w.data.deleteAccount(w.as('ada'), w.user('gus')), 'forbidden');
    await expectCode(w.data.deleteAccount(ANONYMOUS, w.user('gus')), 'not_authenticated');
    expect(await onRoster(oak(), 'gus')).toBe(true);
  });

  it('an account in no club deletes with nothing to do', async () => {
    expect(await deleteAccount('nora')).toEqual({ clubsLeft: 0, clubsDeleted: 0 });
  });
});
