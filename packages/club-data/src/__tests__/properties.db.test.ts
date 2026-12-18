// A club's properties (docs/SPEC.md "Properties", Milestone 15): who reads and writes them, the
// shared rule among the club's ground, the cap, acreage, and the lazy move of a club's line from
// before properties into its first property.
import { GetCommand, PutCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import {
  ONE_OUTLINE,
  type Polygon,
  PROPERTIES_PER_CLUB_MAX,
  PROPERTY_PROBLEMS,
  shapeAcres,
} from '@huntclub/shared';
import { NOT_ONE_OUTLINE_SHAPES } from '@huntclub/shared/testing';
import { SERVICE } from '../index';
import { keys } from '../items';
import { POLYGON, World, box, expectCode, refusal } from '../testing/world';

let w: World;
const oak = () => w.club('Oak Ridge');

const add = (name: string, boundary: Polygon, actor = w.as('ada')) =>
  w.data.createProperty(actor, oak(), { name, boundary });

beforeEach(async () => {
  w = await World.seedTwoClubs();
});
afterEach(() => w.destroy());

/** A club stored before properties: its line and acreage on the club item, and a map pack. */
async function oldClub(fields: Record<string, unknown>) {
  const clubId = await w.createClub('Old Club', 'olive');
  await w.storeClubFields(clubId, fields);
  const packId = '00000000-0000-4000-8000-0000000000aa';
  await w.raw.send(
    new PutCommand({
      TableName: w.tableName,
      Item: {
        ...keys.inClub(clubId, 'mapPack', packId),
        id: packId,
        clubId,
        bounds: [-90, 40, -89.99, 40.01],
        minZoom: 8,
        maxZoom: 15,
        source: 'usgs-topo',
        s3Key: `packs/${clubId}/${packId}.pmtiles`,
        status: 'ready',
        sizeBytes: 10,
        builtAt: w.clock.inDays(0),
        createdAt: w.clock.inDays(0),
        updatedAt: w.clock.inDays(0),
      },
    }),
  );
  return clubId;
}

const clubItem = async (clubId: string) =>
  (await w.raw.send(new GetCommand({ TableName: w.tableName, Key: keys.club(clubId) }))).Item!;

describe('who reads and writes properties', () => {
  it('members and guests read them; an expired guest, an outsider and a stranger do not', async () => {
    for (const reader of ['ada', 'max', 'gus']) {
      expect((await w.data.listProperties(w.as(reader), oak())).map((p) => p.name)).toEqual([
        'Home Farm',
      ]);
    }
    for (const outsider of ['eve', 'pat', 'nora']) {
      await expectCode(w.data.listProperties(w.as(outsider), oak()), 'no_club_access');
    }
  });

  it('only an admin of the club adds, edits and deletes them', async () => {
    const home = w.property('Home Farm');
    await expectCode(add('Lease', box(-89, 41), w.as('max')), 'forbidden');
    await expectCode(add('Lease', box(-89, 41), w.as('pat')), 'no_club_access');
    await expectCode(w.data.updateProperty(w.as('max'), oak(), home, { name: 'X' }), 'forbidden');
    await expectCode(w.data.deleteProperty(w.as('gus'), oak(), home), 'forbidden');
    await expectCode(w.data.deleteProperty(w.as('pat'), oak(), home), 'no_club_access');
    const lease = await add('Creek Lease', box(-89, 41));
    expect(lease).toMatchObject({ name: 'Creek Lease', meshId: 2, active: true });
    await w.data.updateProperty(w.as('ada'), oak(), lease.id, { name: 'Creek Lease North' });
    await w.data.deleteProperty(w.as('ada'), oak(), lease.id);
    expect((await w.data.listProperties(SERVICE, oak())).map((p) => p.name)).toEqual(['Home Farm']);
  });
});

describe('the shared rule among the club’s ground', () => {
  it('refuses a property on another’s ground, in the rule’s words; a neighbour is fine', async () => {
    // Home Farm is the triangle POLYGON (-90 40, -90 40.01, -89.99 40.01).
    expect(await refusal(add('Overlap', box(-90.005, 40.002)))).toEqual({
      code: 'invalid',
      message: PROPERTY_PROBLEMS.overlapsProperty('Home Farm'),
    });
    await expect(add('West 80', box(-90.01, 40))).resolves.toMatchObject({ name: 'West 80' });
  });

  it('refuses a redrawn line that leaves one of its zones outside, naming it', async () => {
    // North 40 is drawn on Home Farm's own line, so it lies inside it.
    const home = w.property('Home Farm');
    expect(
      await refusal(w.data.updateProperty(w.as('ada'), oak(), home, { boundary: box(-89, 41) })),
    ).toEqual({ code: 'invalid', message: PROPERTY_PROBLEMS.leavesZoneOutside('North 40') });
    const bigger = box(-90.002, 39.998, 0.02);
    await expect(
      w.data.updateProperty(w.as('ada'), oak(), home, { boundary: bigger }),
    ).resolves.toMatchObject({ boundary: bigger });
  });

  it('checks its zones against its line when it is turned back on, as for a redrawn one', async () => {
    const home = w.property('Home Farm');
    await w.data.updateProperty(w.as('ada'), oak(), home, { active: false });
    // While off, its line may move away from North 40 (nothing checks an inactive line's zones).
    await w.data.updateProperty(w.as('ada'), oak(), home, { boundary: box(-89, 41) });
    expect(
      await refusal(w.data.updateProperty(w.as('ada'), oak(), home, { active: true })),
    ).toEqual({ code: 'invalid', message: PROPERTY_PROBLEMS.leavesZoneOutside('North 40') });
    expect((await w.data.listProperties(SERVICE, oak()))[0]).toMatchObject({ active: false });
  });

  it(`caps a club at ${PROPERTIES_PER_CLUB_MAX} properties`, async () => {
    for (let i = 1; i < PROPERTIES_PER_CLUB_MAX; i++)
      await add(`Lease ${i}`, box(-89, 41 + i * 0.02));
    expect(await refusal(add('One more', box(-88, 41)))).toEqual({
      code: 'invalid',
      message: PROPERTY_PROBLEMS.tooMany(),
    });
  });

  it('lets only one of two racing properties take the same ground', async () => {
    const results = await Promise.allSettled([add('A', box(-89, 41)), add('B', box(-89, 41))]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await w.data.listProperties(SERVICE, oak())).toHaveLength(2);
  });
});

describe('acreage', () => {
  it('is the typed figure or the line’s, and the club’s is the sum of its properties', async () => {
    const home = w.property('Home Farm');
    const lease = await add('Lease', box(-89, 41));
    const club = await w.data.getClub(w.as('max'), oak());
    expect(club.acreage).toBeCloseTo(shapeAcres(POLYGON) + shapeAcres(box(-89, 41)));
    await w.data.updateProperty(w.as('ada'), oak(), home, { acreage: 160 });
    expect((await w.data.getClub(w.as('max'), oak())).acreage).toBeCloseTo(
      160 + shapeAcres(box(-89, 41)),
    );
    const cleared = await w.data.updateProperty(w.as('ada'), oak(), home, { acreage: null });
    expect(cleared).not.toHaveProperty('acreage');
    await w.data.deleteProperty(w.as('ada'), oak(), lease.id);
    expect((await w.data.getClub(w.as('max'), oak())).acreage).toBeCloseTo(shapeAcres(POLYGON));
  });
});

describe('one outline per property line (stored ones read as they are)', () => {
  const refused = { code: 'invalid', message: ONE_OUTLINE.problem };

  it('refuses a hole or a second part on create and update, and on the club’s old line', async () => {
    const home = w.property('Home Farm');
    for (const boundary of NOT_ONE_OUTLINE_SHAPES) {
      expect(await refusal(add('Lease', boundary))).toEqual(refused);
      expect(await refusal(w.data.updateProperty(w.as('ada'), oak(), home, { boundary }))).toEqual(
        refused,
      );
      expect(await refusal(w.data.updateClub(w.as('ada'), oak(), { boundary }))).toEqual(refused);
    }
    expect((await w.data.listProperties(w.as('ada'), oak())).map((p) => p.boundary)).toEqual([
      POLYGON,
    ]);
  });

  it('reads a stored line with a hole or a second part, measures it and lets it be renamed', async () => {
    const home = w.property('Home Farm');
    for (const boundary of NOT_ONE_OUTLINE_SHAPES) {
      await w.storePropertyFields(oak(), home, { boundary });
      const [listed] = await w.data.listProperties(w.as('max'), oak());
      expect(listed!.boundary).toEqual(boundary);
      expect(shapeAcres(listed!.boundary)).toBeGreaterThan(0);
      expect(Number.isFinite((await w.data.getClub(w.as('max'), oak())).acreage)).toBe(true);
      const renamed = await w.data.updateProperty(w.as('ada'), oak(), home, { name: 'Home' });
      expect(renamed).toMatchObject({ name: 'Home', boundary });
    }
  });
});

describe('the move of a club’s line from before properties', () => {
  it('runs once on the first reads, however many race, and the packs get the property', async () => {
    const clubId = await oldClub({ boundary: POLYGON, acreage: 80 });
    const olive = w.as('olive');
    const reads = await Promise.all([
      w.data.getClub(olive, clubId),
      w.data.listProperties(olive, clubId),
      w.data.listMyClubs(olive),
      w.data.getClub(olive, clubId),
      w.data.listProperties(olive, clubId),
      w.data.listMapPacks(olive, clubId),
    ]);
    expect(reads[0]).toMatchObject({ name: 'Old Club', acreage: 80, boundary: POLYGON });
    const properties = await w.data.listProperties(olive, clubId);
    expect(properties).toHaveLength(1);
    expect(properties[0]).toMatchObject({
      name: 'Old Club',
      acreage: 80,
      boundary: POLYGON,
      meshId: 1,
    });
    expect(await clubItem(clubId)).not.toHaveProperty('boundary');
    expect(await clubItem(clubId)).not.toHaveProperty('acreage');
    const [pack] = await w.data.listMapPacks(olive, clubId);
    expect(pack!.propertyId).toBe(properties[0]!.id);

    // Idempotent: more reads change nothing.
    await w.data.getClub(olive, clubId);
    expect(await w.data.listProperties(olive, clubId)).toEqual(properties);
  });

  it('a first read that another read beat to the move reads the club as moved', async () => {
    // Deterministic, unlike the race above: the other read moves the line just before this
    // read's transaction, which is then refused, so this read reads the moved club.
    const clubId = await oldClub({ boundary: POLYGON, acreage: 80 });
    const olive = w.as('olive');
    w.interceptBefore(TransactWriteCommand, () => w.data.getClub(olive, clubId));
    expect(await w.data.getClub(olive, clubId)).toMatchObject({ acreage: 80, boundary: POLYGON });
    expect(await w.data.listProperties(olive, clubId)).toHaveLength(1);
  });

  it('gives a property the line’s acres when the club had none typed', async () => {
    const clubId = await oldClub({ boundary: POLYGON });
    const [property] = await w.data.listProperties(SERVICE, clubId);
    expect(property).not.toHaveProperty('acreage');
    expect((await w.data.getClub(SERVICE, clubId)).acreage).toBeCloseTo(shapeAcres(POLYGON));
  });
});

describe('the move of a club’s line from before properties', () => {
  it('leaves a club with no line without a property until one is drawn', async () => {
    const clubId = await w.createClub('Bare Club', 'bea');
    expect(await w.data.listProperties(SERVICE, clubId)).toEqual([]);
    const club = await w.data.getClub(SERVICE, clubId);
    expect(club).not.toHaveProperty('boundary');
    expect(club).not.toHaveProperty('acreage');
    // An app from before properties draws the line: it becomes the first property.
    await w.data.updateClub(w.as('bea'), clubId, { boundary: POLYGON });
    expect(await w.data.listProperties(SERVICE, clubId)).toMatchObject([
      { name: 'Bare Club', boundary: POLYGON },
    ]);
  });
});

describe('map packs of a property', () => {
  it('are keyed by the property, and go with it', async () => {
    const lease = await add('Lease', box(-89, 41));
    const start = {
      propertyId: lease.id,
      bounds: [-89, 41, -88.99, 41.01] as [number, number, number, number],
      minZoom: 8,
      maxZoom: 15,
      source: 'usgs-topo',
    };
    const pack = await w.data.startMapPackBuild(w.as('ada'), oak(), start);
    expect(pack.propertyId).toBe(lease.id);
    await w.data.finishMapPack(SERVICE, oak(), pack.id, {
      ready: { sizeBytes: 1, builtAt: w.clock.inDays(0) },
    });
    expect(await w.data.getPropertyForMapPack(w.as('ada'), oak(), lease.id)).toMatchObject({
      property: { id: lease.id },
    });
    // Two properties: the request has to name one.
    await expectCode(w.data.getPropertyForMapPack(w.as('ada'), oak()), 'invalid');
    await w.data.deleteProperty(w.as('ada'), oak(), lease.id);
    expect(await w.data.listMapPacks(w.as('max'), oak())).toEqual([]);
    await expectCode(w.data.startMapPackBuild(w.as('ada'), oak(), start), 'not_found');
  });
});

describe('a club rename (UI Director, 2026-12-11)', () => {
  it('renames the properties still named after the club, and only those', async () => {
    await add('Oak Ridge', box(-89.95, 40, 0.01));
    await w.data.updateClub(w.as('ada'), oak(), { name: 'Oak Ridge Hunt Club' });
    const names = (await w.data.listProperties(SERVICE, oak())).map((p) => p.name).sort();
    expect(names).toEqual(['Home Farm', 'Oak Ridge Hunt Club']);
    // Only a name change renames: another field leaves the properties as they are.
    await w.data.updateClub(w.as('ada'), oak(), { overdueGraceMinutes: 40 });
    expect((await w.data.listProperties(SERVICE, oak())).map((p) => p.name).sort()).toEqual(names);
  });
});
