// Port of supabase/tests/database/10_clubs_and_secrets.test.sql.
import { DeleteCommand } from '@aws-sdk/lib-dynamodb';
import {
  APP_FEATURE_LEVEL,
  clubLocationPolicy,
  membersBehindForZoneOnly,
  propertyLinePolygon,
  zoneOnlyWaitsFor,
} from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { ANONYMOUS, SERVICE } from '../index';
import { isActiveMembership } from '../authz';
import { keys } from '../items';
import { World, expectCode, keyOf, profile } from '../testing/world';

let w: World;
beforeAll(async () => {
  w = await World.seedTwoClubs();
});
afterAll(() => w.destroy());

const oak = () => w.club('Oak Ridge');
const pine = () => w.club('Pine Hollow');

const members = async () =>
  (await w.data.listMembers(SERVICE, oak())).filter((m) => isActiveMembership(m, w.clock.now()));

describe('clubs', () => {
  it('a member sees only their own club', async () => {
    const mine = await w.data.listMyClubs(w.as('max'));
    expect(mine.map((c) => c.club.name)).toEqual(['Oak Ridge']);
    expect((await w.data.getClub(w.as('max'), oak())).name).toBe('Oak Ridge');
    await expectCode(w.data.getClub(w.as('max'), pine()), 'no_club_access');
  });

  it('a member cannot rename the club', async () => {
    await expectCode(w.data.updateClub(w.as('max'), oak(), { name: 'Max Ridge' }), 'forbidden');
    expect((await w.data.getClub(SERVICE, oak())).name).toBe('Oak Ridge');
  });

  it('a member cannot create clubs (provisioning Lambda only)', async () => {
    await expectCode(
      w.data.createClub(w.as('max'), {
        club: { name: 'Rogue Club' },
        admin: { userId: w.user('max'), ...profile('max') },
      }),
      'forbidden',
    );
  });

  it('an admin updates their club', async () => {
    const club = await w.data.updateClub(w.as('ada'), oak(), { overdueGraceMinutes: 45 });
    expect(club.overdueGraceMinutes).toBe(45);
    expect(club.name).toBe('Oak Ridge');
  });

  it('an app from before properties saves its line as the first property; the shared rule refuses one that crosses itself; a member cannot', async () => {
    const line = SAMPLE_PROPERTY.boundary;
    expect((await w.data.updateClub(w.as('ada'), oak(), { boundary: line })).boundary).toEqual(
      line,
    );
    const bowTie = propertyLinePolygon([
      [-90, 40],
      [-89.99, 40.01],
      [-89.99, 40],
      [-90, 40.01],
    ]);
    await expectCode(w.data.updateClub(w.as('ada'), oak(), { boundary: bowTie }), 'invalid');
    await expectCode(w.data.updateClub(w.as('max'), oak(), { boundary: line }), 'forbidden');
    expect((await w.data.getClub(SERVICE, oak())).boundary).toEqual(line);
    const [first] = await w.data.listProperties(SERVICE, oak());
    expect(first).toMatchObject({ name: 'Home Farm', boundary: line });
  });
});

describe('club time zone', () => {
  it("an admin sets the club's time zone (an IANA name), kept with the club; a member cannot", async () => {
    expect((await w.data.getClub(SERVICE, oak())).timeZone).toBeUndefined();
    const club = await w.data.updateClub(w.as('ada'), oak(), { timeZone: 'America/Chicago' });
    expect(club.timeZone).toBe('America/Chicago');
    expect((await w.data.getClub(w.as('max'), oak())).timeZone).toBe('America/Chicago');
    await expectCode(w.data.updateClub(w.as('ada'), oak(), { timeZone: 'Central' }), 'invalid');
    await expectCode(
      w.data.updateClub(w.as('max'), oak(), { timeZone: 'America/Denver' }),
      'forbidden',
    );
    expect((await w.data.getClub(SERVICE, oak())).timeZone).toBe('America/Chicago');
  });

  it('a new club keeps the time zone it was created with', async () => {
    const club = await w.data.createClub(SERVICE, {
      club: { name: 'Cedar Bend', timeZone: 'America/New_York' },
      admin: { userId: w.user('cal'), ...profile('cal') },
    });
    expect((await w.data.getClub(SERVICE, club.id)).timeZone).toBe('America/New_York');
  });
});

describe('clubs', () => {
  it('judges an old app’s line before anything else: a refused one leaves the name unchanged', async () => {
    // A good shape, but it would leave Home Farm's zone (North 40) outside its line.
    const elsewhere = propertyLinePolygon([
      [-80, 40],
      [-79.99, 40],
      [-79.99, 40.01],
      [-80, 40.01],
    ]);
    await expectCode(
      w.data.updateClub(w.as('ada'), oak(), { name: 'Renamed Ridge', boundary: elsewhere }),
      'invalid',
    );
    expect((await w.data.getClub(SERVICE, oak())).name).toBe('Oak Ridge');
  });
});

describe('clubs', () => {
  describe('location policy (Milestone 17)', () => {
    it('a club starts at Exact location (owner rule: the default, and the lowest level)', async () => {
      const club = await w.data.getClub(w.as('max'), oak());
      expect(clubLocationPolicy(club)).toBe('exact');
    });

    it('only an admin sets it', async () => {
      await expectCode(
        w.data.updateClub(w.as('max'), oak(), { locationPolicy: 'exact' }),
        'forbidden',
      );
      await expectCode(
        w.data.updateClub(w.as('ada'), pine(), { locationPolicy: 'exact' }),
        'no_club_access',
      );
      await expectCode(
        w.data.updateClub(w.as('ada'), oak(), { locationPolicy: 'nearby' as never }),
        'invalid',
      );
    });

    it("Zone only waits until every active member's app knows it, then members read it", async () => {
      // No app has reported its level yet: refused, by count, never by name.
      const refusal = w.data.updateClub(w.as('ada'), oak(), { locationPolicy: 'zone' });
      await expectCode(refusal, 'conflict');
      const behind = membersBehindForZoneOnly(await members());
      await expect(refusal).rejects.toThrow(zoneOnlyWaitsFor(behind.length));
      expect(clubLocationPolicy(await w.data.getClub(SERVICE, oak()))).toBe('exact');

      // Each app reports its level with the club sync (a member edits their own profile).
      for (const name of ['ada', 'max', 'gus']) {
        await w.data.updateMemberProfile(w.as(name), oak(), w.user(name), {
          appLevel: APP_FEATURE_LEVEL,
        });
      }
      // An expired guest pass does not hold the club back.
      const club = await w.data.updateClub(w.as('ada'), oak(), { locationPolicy: 'zone' });
      expect(club.locationPolicy).toBe('zone');
      expect((await w.data.getClub(w.as('max'), oak())).locationPolicy).toBe('zone');
      const mine = await w.data.listMyClubs(w.as('max'));
      expect(mine[0]!.club.locationPolicy).toBe('zone');

      // Back to Exact is always allowed.
      await w.data.updateClub(w.as('ada'), oak(), { locationPolicy: 'exact' });
      expect((await w.data.getClub(SERVICE, oak())).locationPolicy).toBe('exact');
    });
  });
});

describe('clubs', () => {
  it('an admin cannot update another club', async () => {
    await expectCode(w.data.updateClub(w.as('ada'), pine(), { name: 'Mine' }), 'no_club_access');
  });

  it('only its own admins may delete a club (leave-and-delete-club.db.test.ts)', async () => {
    await expectCode(w.data.deleteClub(w.as('pat'), oak()), 'no_club_access');
    await expectCode(w.data.deleteClub(w.as('max'), oak()), 'forbidden');
    await expectCode(w.data.deleteClub(ANONYMOUS, oak()), 'not_authenticated');
    expect((await w.data.getClub(SERVICE, oak())).id).toBe(oak());
  });

  it('a signed-in non-member sees no clubs', async () => {
    expect(await w.data.listMyClubs(w.as('nora'))).toEqual([]);
    await expectCode(w.data.getClub(w.as('nora'), oak()), 'no_club_access');
  });

  it('an expired guest sees no clubs', async () => {
    expect(await w.data.listMyClubs(w.as('eve'))).toEqual([]);
    await expectCode(w.data.getClub(w.as('eve'), oak()), 'no_club_access');
  });

  it('anonymous users cannot read clubs', async () => {
    await expectCode(w.data.getClub(ANONYMOUS, oak()), 'not_authenticated');
    await expectCode(w.data.listMyClubs(ANONYMOUS), 'not_authenticated');
  });
});

describe('club secret (radio key)', () => {
  it('every new club has its radio key from creation (version 1)', async () => {
    const id = await w.createClub('Cedar Flats', 'ada');
    const secret = await w.data.getClubSecret(w.as('ada'), id);
    expect(secret).toMatchObject({ clubId: id, keyVersion: 1 });
    expect(secret.channelKey).toHaveLength(32);
    const other = await w.data.getClubSecret(SERVICE, await w.createClub('Birch Bend', 'ada'));
    expect(other.channelKey).not.toEqual(secret.channelKey);
  });

  it('a club created before keys were made at creation gets one on first read, once', async () => {
    // Its own admin: ada has made as many clubs as one account may (CLUBS_PER_USER_MAX).
    const id = await w.createClub('Old Mill', 'otto');
    await w.raw.send(new DeleteCommand({ TableName: w.tableName, Key: keys.secret(id) }));
    const [a, b] = await Promise.all([
      w.data.getClubSecret(w.as('otto'), id),
      w.data.getClubSecret(SERVICE, id),
    ]);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ clubId: id, keyVersion: 1 });
    expect(await w.data.getClubSecret(w.as('otto'), id)).toEqual(a);
  });

  it('no key is made for a club that does not exist', async () => {
    await expectCode(w.data.getClubSecret(SERVICE, 'no-such-club'), 'not_found');
  });

  it("an admin reads their own club's key and no other", async () => {
    const secret = await w.data.getClubSecret(w.as('ada'), oak());
    expect(secret.channelKey).toHaveLength(32);
    await expectCode(w.data.getClubSecret(w.as('ada'), pine()), 'no_club_access');
  });

  it("an admin resets their club's key", async () => {
    const before = await w.data.getClubSecret(w.as('ada'), oak());
    const after = await w.data.setClubSecret(w.as('ada'), oak(), keyOf('ef'));
    expect(after.channelKey).toEqual(keyOf('ef'));
    expect(after.keyVersion).toBe(before.keyVersion + 1);
  });

  it('a member cannot read the club key', async () => {
    await expectCode(w.data.getClubSecret(w.as('max'), oak()), 'forbidden');
  });

  it('a member cannot change the club key', async () => {
    await expectCode(w.data.setClubSecret(w.as('max'), oak(), keyOf('00')), 'forbidden');
    expect((await w.data.getClubSecret(SERVICE, oak())).channelKey).toEqual(keyOf('ef'));
  });
});

describe('club secret (radio key)', () => {
  it('a guest cannot read the club key', async () => {
    await expectCode(w.data.getClubSecret(w.as('gus'), oak()), 'forbidden');
  });

  it("another club's admin cannot write this club's key", async () => {
    await expectCode(w.data.setClubSecret(w.as('pat'), oak(), keyOf('11')), 'no_club_access');
  });

  it('the service reads every key (Lambdas)', async () => {
    expect((await w.data.getClubSecret(SERVICE, oak())).channelKey).toEqual(keyOf('ef'));
    expect((await w.data.getClubSecret(SERVICE, pine())).channelKey).toEqual(keyOf('cd'));
  });
});
