// Leave club (DELETE your own membership) and Delete club (DELETE /clubs/{id}, admins): who may,
// the refusals (the only admin while others are on the roster or alone; a plan that still bills)
// and, for a deleted club, that nothing it owned is left in the table but its billing records.
import { DeleteCommand, GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { derivedMeshId, type SubscriptionStatus } from '@huntclub/shared';
import { ANONYMOUS, SERVICE, isClubDataError } from '../index';
import { ATTR, GSI1, gsi1Keys, keys, type Key } from '../items';
import { SEAT_ATTRS } from '../repository/seats';
import { World, expectCode } from '../testing/world';

let w: World;
beforeAll(async () => {
  w = await World.seedTwoClubs();
});
afterAll(() => w.destroy());

const raw = async (key: Key) =>
  (await w.raw.send(new GetCommand({ TableName: w.tableName, Key: key, ConsistentRead: true })))
    .Item;
const query = async (pk: string, index?: string) =>
  (
    await w.raw.send(
      new QueryCommand({
        TableName: w.tableName,
        ...(index ? { IndexName: index } : { ConsistentRead: true }),
        KeyConditionExpression: '#pk = :pk',
        ExpressionAttributeNames: { '#pk': index ? ATTR.GPK : ATTR.PK },
        ExpressionAttributeValues: { ':pk': pk },
      }),
    )
  ).Items ?? [];
const onRoster = async (clubId: string, who: string) =>
  (await w.data.listMembers(SERVICE, clubId)).some((m) => m.userId === w.user(who));
const seats = async (clubId: string) => {
  const club = await raw(keys.club(clubId));
  return { seats: club?.[SEAT_ATTRS.seats], admins: club?.[SEAT_ATTRS.admins] };
};
const leave = (clubId: string, who: string) => w.data.removeMember(w.as(who), clubId, w.user(who));
/** A club of its own: `admin` its first admin, `members` beside them, the plan as given. */
const clubOf = async (
  name: string,
  admin: string,
  plan: SubscriptionStatus | 'none',
  members: string[] = [],
) => {
  const clubId =
    plan === 'none'
      ? await w.provisionClub(name, admin)
      : await w.createClub(name, admin, { status: plan });
  for (const m of members) await w.addMember(name, m);
  return clubId;
};

/**
 * Deer Camp holding every kind of item a club owns (club-data README, Item layout): seeded while
 * its plan is on (places are made only then), then canceled.
 */
async function seedEveryClubItem(): Promise<{ clubId: string; inviteToken: string }> {
  const clubId = await clubOf('Deer Camp', 'dee', 'active', ['dan', 'dot']);
  await w.addMember('Deer Camp', 'dax', 'guest', w.clock.inDays(5));
  await w.addMember('Deer Camp', 'dru', 'admin');
  await w.data.removeMember(w.as('dee'), clubId, w.user('dru')); // its removal record
  const property = await w.createProperty('Deer Camp', 'Deer Farm');
  await w.readyPack('Deer Camp', property.id);
  await w.createZone('Deer Camp', 'Back 40');
  await w.createStand('Deer Camp', 'Oak Ladder');
  await w.data.createStand(w.as('dee'), clubId, {
    name: 'Made Offline',
    type: 'ground_blind',
    lat: 40.005,
    lon: -89.995,
    meshId: derivedMeshId('00000000-0000-4000-8000-00000000dee1'),
  });
  await w.createHarvest('Deer Camp', 'dan', true);
  await w.createHarvest('Deer Camp', 'dot', false);
  const inviteToken = await w.createInvite('Deer Camp');
  await w.data.setClubSecret(SERVICE, clubId, new Uint8Array(32).fill(7));
  await w.startPlan(clubId, { status: 'canceled' });
  return { clubId, inviteToken };
}

const oak = () => w.club('Oak Ridge');

/** Every kind of club item, as its sort key starts. */
const CLUB_ITEM_KINDS = [
  'AREA',
  'CLUB',
  'HARVEST',
  'MAPPACK',
  'MEMBER',
  'MESHCLAIM',
  'MESHID',
  'PROPERTY',
  'REMOVED',
  'SECRET',
  'STAND',
];

describe('Leave club', () => {
  it('a member leaves: off the roster and their club list, a seat freed, their harvests kept', async () => {
    const harvest = await w.createHarvest('Oak Ridge', 'max', true);
    const before = await seats(oak());
    await leave(oak(), 'max');
    expect(await onRoster(oak(), 'max')).toBe(false);
    expect(await w.data.listMyClubs(w.as('max'))).toEqual([]);
    expect(await seats(oak())).toEqual({ seats: Number(before.seats) - 1, admins: before.admins });
    expect((await w.data.listHarvests(SERVICE, oak())).map((h) => h.id)).toContain(harvest.id);
    // Leaving is no removal: an invite they still hold brings them back.
    expect(await raw(keys.removal(oak(), w.user('max')))).toBeUndefined();
  });

  it('a guest leaves (no seat moves)', async () => {
    const before = await seats(oak());
    await leave(oak(), 'gus');
    expect(await onRoster(oak(), 'gus')).toBe(false);
    expect(await seats(oak())).toEqual(before);
  });

  it('nobody leaves for someone else but an admin (that is a removal)', async () => {
    await w.addMember('Oak Ridge', 'kit');
    await expectCode(w.data.removeMember(w.as('pat'), oak(), w.user('kit')), 'no_club_access');
    await expectCode(w.data.removeMember(ANONYMOUS, oak(), w.user('kit')), 'not_authenticated');
    expect(await onRoster(oak(), 'kit')).toBe(true);
  });

  it('an admin leaves while another admin stays', async () => {
    const clubId = await clubOf('Two Admins', 'abe', 'active', ['ben']);
    await w.data.setMemberAccess(w.as('abe'), clubId, w.user('ben'), { role: 'admin' });
    await leave(clubId, 'abe');
    expect(await onRoster(clubId, 'abe')).toBe(false);
    expect(await seats(clubId)).toMatchObject({ admins: 1 });
  });
});

describe('Leave club', () => {
  it.each([
    ['active', true],
    ['canceled', false],
  ] as const)(
    'the only admin is refused while others are on the roster (plan %s), naming the club',
    async (plan, livePlan) => {
      const name = `Sole ${plan}`;
      const clubId = await clubOf(name, `sole-${plan}`, plan, [`hunter-${plan}`]);
      const refused = await leave(clubId, `sole-${plan}`).then(
        () => undefined,
        (e: unknown) => (isClubDataError(e, 'sole_admin') ? e.clubs : e),
      );
      expect(refused).toEqual([{ id: clubId, name, livePlan }]);
      expect(await onRoster(clubId, `sole-${plan}`)).toBe(true);
    },
  );

  it('the only one in the club is refused: delete the club instead', async () => {
    const clubId = await clubOf('Solo Lease', 'solo', 'none');
    // A guest whose pass is over is nobody.
    await w.addMember('Solo Lease', 'gone', 'guest', w.clock.inDays(-1));
    await expectCode(leave(clubId, 'solo'), 'last_admin');
    expect(await onRoster(clubId, 'solo')).toBe(true);
  });
});

describe('Delete club', () => {
  it('is for its own admins only', async () => {
    const clubId = await clubOf('Guarded Camp', 'gia', 'canceled', ['hank']);
    await w.addMember('Guarded Camp', 'gale', 'guest', w.clock.inDays(3));
    await expectCode(w.data.deleteClub(w.as('hank'), clubId), 'forbidden');
    await expectCode(w.data.deleteClub(w.as('gale'), clubId), 'forbidden');
    await expectCode(w.data.deleteClub(w.as('pat'), clubId), 'no_club_access');
    await expectCode(w.data.deleteClub(ANONYMOUS, clubId), 'not_authenticated');
    expect(await raw(keys.club(clubId))).toBeDefined();
  });

  it.each(['trialing', 'active', 'past_due'] as const)(
    'is refused while the plan is %s (cancel it on Billing first); nothing is deleted',
    async (status) => {
      const name = `Billing ${status.replace('_', ' ')}`;
      const admin = `billing-${status.replace('_', '-')}`;
      const clubId = await clubOf(name, admin, status, [`${admin}-hunter`]);
      await expectCode(w.data.deleteClub(w.as(admin), clubId), 'plan_active');
      expect(await raw(keys.club(clubId))).toBeDefined();
      expect(await onRoster(clubId, `${admin}-hunter`)).toBe(true);
    },
  );
});

describe('Delete club', () => {
  describe('with the plan canceled', () => {
    let clubId: string;
    let inviteToken: string;
    const people = ['dee', 'dan', 'dot', 'dax'];
    beforeAll(async () => {
      ({ clubId, inviteToken } = await seedEveryClubItem());
    });

    it('an admin deletes it: nothing it owned is left but its billing records', async () => {
      const partition = keys.clubPartition(clubId)[ATTR.PK];
      const kinds = new Set((await query(partition)).map((i) => String(i[ATTR.SK]).split('#')[0]));
      // The seed really holds every kind of club item.
      expect([...kinds].sort()).toEqual([...CLUB_ITEM_KINDS].sort());
      expect([...w.packFiles.keys].some((k) => k.includes(clubId))).toBe(true);

      await w.data.deleteClub(w.as('dee'), clubId);

      expect(await query(partition)).toEqual([]);
      expect(await query(gsi1Keys.clubInvitesPartition(clubId), GSI1)).toEqual([]);
      expect(await raw(keys.invite(inviteToken))).toBeUndefined();
      expect([...w.packFiles.keys].filter((k) => k.includes(clubId))).toEqual([]);
      for (const who of people) {
        const mine = await query(gsi1Keys.userPartition(w.user(who)), GSI1);
        expect(mine.filter((i) => String(i[ATTR.PK]).includes(clubId))).toEqual([]);
        expect(await w.data.listMyClubs(w.as(who))).toEqual([]);
      }
      // Stripe's records stay: they name no person, and the club API never writes them.
      expect(await raw(keys.subscription(clubId))).toBeDefined();
    });

    it('then it is gone for everyone: asked again, no one is in it', async () => {
      await expectCode(w.data.deleteClub(w.as('dee'), clubId), 'no_club_access');
      await expectCode(w.data.getClub(w.as('dan'), clubId), 'no_club_access');
    });
  });

  it('a club with no plan yet is deleted the same way', async () => {
    const clubId = await clubOf('New Camp', 'nat', 'none', ['ned']);
    await w.data.deleteClub(w.as('nat'), clubId);
    expect(await query(keys.clubPartition(clubId)[ATTR.PK])).toEqual([]);
  });

  it('sent again after failing part way (its club item already gone), it finishes', async () => {
    const clubId = await clubOf('Half Camp', 'hal', 'none');
    await w.raw.send(new DeleteCommand({ TableName: w.tableName, Key: keys.club(clubId) }));
    await w.data.deleteClub(w.as('hal'), clubId);
    expect(await raw(keys.inClub(clubId, 'member', w.user('hal')))).toBeUndefined();
  });
});

describe('Delete club', () => {
  it('leaves every other club as it was', async () => {
    expect(await w.data.listMembers(w.as('pat'), w.club('Pine Hollow'))).toHaveLength(1);
    expect(await w.data.listStands(w.as('pat'), w.club('Pine Hollow'))).toHaveLength(1);
  });
});
