// What freezes with a club's features (docs/SPEC.md "When a subscription lapses"), and the plan's
// seat limit on every way onto the roster (repository/openPlan.ts).
import { DAY_MS } from '@huntclub/shared';
import { SERVICE } from '../index';
import { POLYGON, World, box, expectCode, profile } from '../testing/world';

let w: World;
beforeAll(async () => {
  w = await World.seedTwoClubs();
  await w.data.putPlan(SERVICE, {
    id: 'tiny_test_plan',
    name: 'Tiny',
    memberLimit: 2,
    active: true,
  });
  // One of two seats taken (its admin); a guest who could be made a member.
  await w.createClub('Small Camp', 'sid', { plan: 'tiny_test_plan' });
  await w.addMember('Small Camp', 'gil', 'guest', w.clock.inDays(5));
  await w.createClub('Lapsed Lodge', 'lou');
  await w.addMember('Lapsed Lodge', 'gwen', 'guest', w.clock.inDays(5));
  await w.createProperty('Lapsed Lodge', 'Lodge Farm');
  await w.createZone('Lapsed Lodge', 'Lodge Zone');
  await w.createStand('Lapsed Lodge', 'Lodge Stand');
  await w.startPlan(w.club('Lapsed Lodge'), { status: 'canceled' });
});
afterAll(() => w.destroy());

const small = () => w.club('Small Camp');
const lapsed = () => w.club('Lapsed Lodge');
const join = (name: string, token: string) => w.data.redeemInvite(w.as(name), token, profile(name));

describe('seat limit: an admin cannot take the roster past the plan', () => {
  it('admits a member into the last seat, then refuses the next with club_full', async () => {
    const token = await w.createInvite('Small Camp');
    await join('sam', token);
    await expectCode(join('sue', token), 'club_full');
    // Guests never take a seat.
    await join(
      'gia',
      await w.createInvite('Small Camp', { role: 'guest', memberExpiresAt: w.clock.inDays(1) }),
    );
  });

  it('refuses to make a guest a member of a full club, and changes nothing', async () => {
    await expectCode(
      w.data.setMemberAccess(w.as('sid'), small(), w.user('gil'), { role: 'member' }),
      'club_full',
    );
    const gil = (await w.data.listMembers(SERVICE, small())).find(
      (m) => m.userId === w.user('gil'),
    );
    expect(gil?.role).toBe('guest');
  });

  it('makes a guest a member once a seat is free', async () => {
    await w.data.removeMember(w.as('sid'), small(), w.user('sam'));
    const gil = await w.data.setMemberAccess(w.as('sid'), small(), w.user('gil'), {
      role: 'member',
    });
    expect(gil.role).toBe('member');
  });
});

describe('a club whose features are frozen (subscription canceled)', () => {
  it('refuses property, zone and stand edits with club_inactive', async () => {
    const admin = w.as('lou');
    const [farm] = await w.data.listProperties(admin, lapsed());
    const [zone] = await w.data.listZones(admin, lapsed());
    const [stand] = await w.data.listStands(admin, lapsed());
    const refused = [
      w.data.createProperty(admin, lapsed(), { name: 'More', boundary: box(-80, 40) }),
      w.data.updateProperty(admin, lapsed(), farm!.id, { name: 'Renamed' }),
      w.data.deleteProperty(admin, lapsed(), farm!.id),
      w.data.createZone(admin, lapsed(), { name: 'Another', boundary: POLYGON }),
      w.data.updateZone(admin, lapsed(), zone!.id, { active: false }),
      w.data.deleteZone(admin, lapsed(), zone!.id),
      w.data.createStand(admin, lapsed(), {
        name: 'New',
        type: 'ladder',
        lat: 40.005,
        lon: -89.995,
      }),
      w.data.updateStand(admin, lapsed(), stand!.id, { name: 'Renamed' }),
      w.data.deleteStand(admin, lapsed(), stand!.id),
    ];
    for (const write of refused) await expectCode(write, 'club_inactive');
    // Members still read everything, offline use included.
    expect(await w.data.listStands(w.as('gwen'), lapsed())).toHaveLength(1);
    expect(await w.data.listProperties(w.as('gwen'), lapsed())).toHaveLength(1);
  });

  it('answers forbidden before club_inactive to someone who could never edit', async () => {
    await expectCode(
      w.data.createZone(w.as('gwen'), lapsed(), { name: 'Mine', boundary: POLYGON }),
      'forbidden',
    );
  });

  it('refuses new invites and access changes with club_inactive', async () => {
    await expectCode(
      w.data.createInvite(w.as('lou'), lapsed(), { expiresAt: w.clock.inDays(7) }),
      'club_inactive',
    );
    await expectCode(
      w.data.setMemberAccess(w.as('lou'), lapsed(), w.user('gwen'), { role: 'member' }),
      'club_inactive',
    );
  });
});

describe('a club whose features are frozen (subscription canceled)', () => {
  it('refuses a line from an app before properties before renaming the club', async () => {
    await expectCode(
      w.data.updateClub(w.as('lou'), lapsed(), { name: 'Renamed Lodge', boundary: box(-89, 41) }),
      'club_inactive',
    );
    expect((await w.data.getClub(SERVICE, lapsed())).name).toBe('Lapsed Lodge');
  });

  it('lets the service (provisioning, seeds) through, as every rule does', async () => {
    await w.createStand('Lapsed Lodge', 'Seeded Stand');
  });
});

describe('the entitlement phones get (and the club API signs)', () => {
  it('is open exactly while edits are: an entitled status on a known plan', async () => {
    expect((await w.data.getEntitlement(w.as('sid'), small())).featuresUntil).toEqual(
      expect.any(String),
    );
    const closed = await w.data.getEntitlement(w.as('gwen'), lapsed());
    expect(closed).toMatchObject({ clubId: lapsed(), status: 'canceled' });
    expect(closed.featuresUntil).toBeUndefined();

    // Active, but on a plan the club API does not know: edits refuse, so no features either.
    const unknown = await w.createClub('Ghost Camp', 'gus2', { plan: 'no_such_plan' });
    await expectCode(
      w.data.createZone(w.as('gus2'), unknown, { name: 'Z', boundary: POLYGON }),
      'club_inactive',
    );
    const ghost = await w.data.getEntitlement(w.as('gus2'), unknown);
    expect(ghost).toMatchObject({ status: 'active' });
    expect(ghost.featuresUntil).toBeUndefined();
  });
});

describe('invites', () => {
  it('a guest invite must say when the guest pass ends', async () => {
    await expectCode(
      w.data.createInvite(w.as('ada'), w.club('Oak Ridge'), {
        role: 'guest',
        expiresAt: w.clock.inDays(1),
      }),
      'invalid',
    );
  });

  it('refuses an invite, or a guest pass, that has already ended by the club API’s clock', async () => {
    const oak = w.club('Oak Ridge');
    await expectCode(
      w.data.createInvite(w.as('ada'), oak, { expiresAt: w.clock.inDays(-1) }),
      'invalid',
    );
    await expectCode(
      w.data.createInvite(w.as('ada'), oak, {
        role: 'guest',
        expiresAt: w.clock.inDays(1),
        memberExpiresAt: w.clock.inDays(-0.01),
      }),
      'invalid',
    );
    // Valid now, refused once the clock passes it.
    const later = { expiresAt: w.clock.inDays(0.5) };
    await w.data.createInvite(w.as('ada'), oak, later);
    w.clock.advance(DAY_MS);
    await expectCode(w.data.createInvite(w.as('ada'), oak, later), 'invalid');
  });
});
