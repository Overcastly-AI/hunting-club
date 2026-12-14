// Port of supabase/tests/database/40_invites_zones_stands.test.sql: invites (admins
// only), zones and stands (members read, admins write).
import { propertyLinePolygon } from '@huntclub/shared';
import { SERVICE } from '../index';
import { POLYGON, World, expectCode } from '../testing/world';

let w: World;
beforeAll(async () => {
  w = await World.seedTwoClubs();
  await w.createInvite('Oak Ridge');
});
afterAll(() => w.destroy());

const oak = () => w.club('Oak Ridge');
const pine = () => w.club('Pine Hollow');
const standAt = (name: string) => ({ name, type: 'ladder' as const, lat: 40, lon: -90 });

describe('invites', () => {
  it("an admin reads their club's invites", async () => {
    expect(await w.data.listInvites(w.as('ada'), oak())).toHaveLength(1);
  });

  it('an admin creates a guest pass invite', async () => {
    const invite = await w.data.createInvite(w.as('ada'), oak(), {
      role: 'guest',
      expiresAt: w.clock.inDays(1),
      memberExpiresAt: w.clock.inDays(3),
    });
    expect(invite).toMatchObject({ role: 'guest', uses: 0, createdBy: w.user('ada') });
  });

  it('an admin revokes an invite', async () => {
    const guestInvite = (await w.data.listInvites(w.as('ada'), oak())).find(
      (i) => i.role === 'guest',
    );
    await w.data.deleteInvite(w.as('ada'), oak(), guestInvite!.id);
    expect(await w.data.listInvites(w.as('ada'), oak())).toHaveLength(1);
  });

  it('a member cannot read invite tokens', async () => {
    await expectCode(w.data.listInvites(w.as('max'), oak()), 'forbidden');
  });

  it('a member cannot create invites', async () => {
    await expectCode(
      w.data.createInvite(w.as('max'), oak(), { expiresAt: w.clock.inDays(1) }),
      'forbidden',
    );
  });

  it("another club's admin cannot read these invites", async () => {
    await expectCode(w.data.listInvites(w.as('pat'), oak()), 'no_club_access');
  });
});

describe('zones', () => {
  it("a member reads their club's zones", async () => {
    expect((await w.data.listZones(w.as('max'), oak())).map((a) => a.name)).toEqual(['North 40']);
  });

  it('a member cannot add zones', async () => {
    await expectCode(
      w.data.createZone(w.as('max'), oak(), { name: 'Creek Bottom', boundary: POLYGON }),
      'forbidden',
    );
  });

  it('a member cannot rename zones', async () => {
    const [zone] = await w.data.listZones(SERVICE, oak());
    await expectCode(
      w.data.updateZone(w.as('max'), oak(), zone!.id, { name: "Max's 40" }),
      'forbidden',
    );
  });

  it('an admin adds a zone, on the property it is drawn in', async () => {
    const zone = await w.data.createZone(w.as('pat'), pine(), {
      name: 'Creek Bottom',
      boundary: POLYGON,
    });
    const [pineLease] = await w.data.listProperties(SERVICE, pine());
    expect(zone).toMatchObject({
      name: 'Creek Bottom',
      active: true,
      meshId: 1,
      propertyId: pineLease!.id,
    });
  });

  it('the shared shape rule refuses a zone that crosses itself', async () => {
    const bowTie = propertyLinePolygon([
      [-90, 40],
      [-89.99, 40.01],
      [-89.99, 40],
      [-90, 40.01],
    ]);
    await expectCode(
      w.data.createZone(w.as('ada'), oak(), { name: 'Bow Tie', boundary: bowTie }),
      'invalid',
    );
  });
});

describe('zones', () => {
  it('an expired guest sees no zones', async () => {
    await expectCode(w.data.listZones(w.as('eve'), oak()), 'no_club_access');
  });
});

describe('stands', () => {
  it("a guest reads their club's stands only", async () => {
    expect((await w.data.listStands(w.as('gus'), oak())).map((s) => s.name)).toEqual([
      'Creek Stand',
    ]);
    await expectCode(w.data.listStands(w.as('gus'), pine()), 'no_club_access');
  });

  it('a member cannot add stands', async () => {
    await expectCode(w.data.createStand(w.as('max'), oak(), standAt('My Stand')), 'forbidden');
  });

  it('a member cannot change stands', async () => {
    const [stand] = await w.data.listStands(SERVICE, oak());
    await expectCode(
      w.data.updateStand(w.as('max'), oak(), stand!.id, { active: false }),
      'forbidden',
    );
  });

  it('a member cannot delete stands', async () => {
    const [stand] = await w.data.listStands(SERVICE, oak());
    await expectCode(w.data.deleteStand(w.as('max'), oak(), stand!.id), 'forbidden');
  });

  it('an admin adds a stand', async () => {
    const stand = await w.data.createStand(w.as('ada'), oak(), {
      name: 'Field Blind',
      type: 'ground_blind',
      lat: 40.002,
      lon: -89.998,
    });
    expect(stand).toMatchObject({ name: 'Field Blind', clubId: oak(), active: true });
  });

  it("an admin cannot edit another club's stands", async () => {
    const [ridge] = await w.data.listStands(SERVICE, pine());
    await expectCode(
      w.data.updateStand(w.as('ada'), pine(), ridge!.id, { notes: 'Moved' }),
      'no_club_access',
    );
    // Nor through their own club: the stand isn't in Oak Ridge's partition.
    await expectCode(
      w.data.updateStand(w.as('ada'), oak(), ridge!.id, { notes: 'Moved' }),
      'not_found',
    );
  });
});

describe('stands', () => {
  it('an admin cannot add stands to another club', async () => {
    await expectCode(w.data.createStand(w.as('ada'), pine(), standAt('Planted')), 'no_club_access');
  });

  it('a user in no club sees no stands', async () => {
    await expectCode(w.data.listStands(w.as('nora'), oak()), 'no_club_access');
  });

  it("a stand's zone is where it stands: apps from before zones read it as areaId", async () => {
    const creekStand = async () =>
      (await w.data.listStands(SERVICE, oak())).find((s) => s.name === 'Creek Stand');
    const [north40] = (await w.data.listZones(SERVICE, oak())).filter((a) => a.name === 'North 40');
    expect((await creekStand())?.areaId).toBe(north40!.id);
    // An old app's areaId is taken and dropped, never stored.
    const moved = await w.data.updateStand(w.as('ada'), oak(), (await creekStand())!.id, {
      areaId: '00000000-0000-4000-8000-00000000dead',
      notes: 'Moved',
    });
    expect(moved.areaId).toBe(north40!.id);
    await w.data.deleteZone(w.as('ada'), oak(), north40!.id);
    expect((await creekStand())?.areaId).toBeUndefined();
  });
});
