// Port of supabase/tests/database/45_mesh_ids.test.sql: radio ids for stands and
// zones are server-assigned, per club and kind, from 1, never reused, immutable; and the
// derived ids phones propose for places they made offline.
import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { derivedMeshId, isDerivedMeshId, propertyLinePolygon } from '@huntclub/shared';
import { SERVICE } from '../index';
import { ATTR, keys } from '../items';
import { POLYGON, World, expectCode } from '../testing/world';

let w: World;
beforeAll(async () => {
  w = await World.seedTwoClubs();
});
afterAll(() => w.destroy());

const oak = () => w.club('Oak Ridge');
const stand = (name: string) => ({ name, type: 'ladder' as const, lat: 40, lon: -90 });
const meshIds = async (clubId: string) =>
  (await w.data.listStands(SERVICE, clubId)).map((s) => s.meshId).sort((a, b) => a - b);
const standNamed = async (name: string) =>
  (await w.data.listStands(SERVICE, oak())).find((s) => s.name === name)!;

it('stands get sequential ids from 1, and a client cannot supply a mesh id', async () => {
  await expectCode(
    w.data.createStand(w.as('ada'), oak(), { ...stand('Spoofed'), meshId: 999 }),
    'invalid',
  );
  await w.data.createStand(w.as('ada'), oak(), stand('Spoofed'));
  await w.data.createStand(w.as('ada'), oak(), { ...stand('Third'), type: 'ground_blind' });
  expect(await meshIds(oak())).toEqual([1, 2, 3]);
});

it('the next id goes to the next stand (999 was never used)', async () => {
  expect((await standNamed('Spoofed')).meshId).toBe(2);
});

it('zones count separately from stands', async () => {
  const [north40] = await w.data.listZones(SERVICE, oak());
  expect(north40?.meshId).toBe(1);
});

it('an admin cannot change a mesh id', async () => {
  const third = await standNamed('Third');
  await expectCode(
    w.data.updateStand(w.as('ada'), oak(), third.id, { meshId: 7 } as never),
    'invalid',
  );
  expect((await standNamed('Third')).meshId).toBe(3);
});

it('a stand cannot move to another club', async () => {
  const third = await standNamed('Third');
  await expectCode(
    w.data.updateStand(w.as('ada'), oak(), third.id, { clubId: w.club('Pine Hollow') } as never),
    'invalid',
  );
});

it("a deleted stand's id is never reused", async () => {
  await w.data.deleteStand(w.as('ada'), oak(), (await standNamed('Third')).id);
  const fourth = await w.data.createStand(w.as('ada'), oak(), stand('Fourth'));
  expect(fourth.meshId).toBe(4);
});

it('each club has its own sequence', async () => {
  expect(await meshIds(w.club('Pine Hollow'))).toEqual([1]);
});

it('clients never see or set the counters', async () => {
  for (const s of await w.data.listStands(w.as('max'), oak())) {
    expect(s).not.toHaveProperty('lastValue');
  }
  expect(w.data).not.toHaveProperty('allocateMeshId');
  // The counter items exist only in the table, keyed apart from stands.
  const { Items } = await w.raw.send(
    new QueryCommand({
      TableName: w.tableName,
      KeyConditionExpression: '#pk = :pk AND begins_with(#sk, :sk)',
      ExpressionAttributeNames: { '#pk': ATTR.PK, '#sk': ATTR.SK },
      ExpressionAttributeValues: { ':pk': keys.club(oak())[ATTR.PK], ':sk': 'MESHID#' },
    }),
  );
  expect(Items?.map((i) => [i[ATTR.SK], i.lastValue])).toEqual([
    ['MESHID#AREA', 1],
    ['MESHID#PROPERTY', 1],
    ['MESHID#STAND', 4],
  ]);
});

it('stand mesh ids are unique within a club, even when created concurrently', async () => {
  await Promise.all(
    Array.from({ length: 20 }, (_, i) => w.data.createStand(SERVICE, oak(), stand(`Race ${i}`))),
  );
  const ids = await meshIds(oak());
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toEqual([1, 2, ...Array.from({ length: 21 }, (_, i) => i + 4)]);
});

it('zone mesh ids are unique within a club, even when created concurrently', async () => {
  // Small neighbours in the property's north-west corner (zones never overlap). Writes that lose
  // to a concurrent one read the ground again; a counted id taken meanwhile is never reused.
  const zoneAt = (i: number) =>
    propertyLinePolygon([
      [-90 + i * 0.0005, 40.008],
      [-90 + i * 0.0005 + 0.0004, 40.008],
      [-90 + i * 0.0005 + 0.0004, 40.0095],
      [-90 + i * 0.0005, 40.0095],
    ]);
  const [north40] = await w.data.listZones(SERVICE, oak());
  await w.data.deleteZone(SERVICE, oak(), north40!.id);
  await Promise.all(
    Array.from({ length: 4 }, (_, i) =>
      w.data.createZone(SERVICE, oak(), { name: `Zone ${i}`, boundary: zoneAt(i) }),
    ),
  );
  const ids = (await w.data.listZones(SERVICE, oak())).map((a) => a.meshId);
  expect(ids).toHaveLength(4);
  expect(new Set([1, ...ids]).size).toBe(5);
});

const pine = () => w.club('Pine Hollow');

const proposed = derivedMeshId('00000000-0000-4000-8000-0000000b1e55');

const counter = async (kind: 'STAND' | 'AREA') =>
  (
    await w.raw.send(
      new QueryCommand({
        TableName: w.tableName,
        KeyConditionExpression: '#pk = :pk AND #sk = :sk',
        ExpressionAttributeNames: { '#pk': ATTR.PK, '#sk': ATTR.SK },
        ExpressionAttributeValues: { ':pk': keys.club(pine())[ATTR.PK], ':sk': `MESHID#${kind}` },
      }),
    )
  ).Items?.[0]?.lastValue as number | undefined;

describe('a place made on a phone offline (derived mesh ids, @huntclub/shared meshIds.ts)', () => {
  it('keeps the derived id the phone proposed (and already used on the radio)', async () => {
    const before = await counter('STAND');
    const made = await w.data.createStand(w.as('pat'), pine(), {
      ...stand('Offline Blind'),
      meshId: proposed,
    });
    expect(made.meshId).toBe(proposed);
    expect((await w.data.listStands(SERVICE, pine())).map((s) => s.meshId)).toContain(proposed);
    // The counter is untouched: counted ids carry on from where they were.
    expect(await counter('STAND')).toBe(before);
  });

  it('gives the next counted id to a second place proposing a claimed id', async () => {
    const before = (await counter('STAND'))!;
    const second = await w.data.createStand(w.as('pat'), pine(), {
      ...stand('Other Phone'),
      meshId: proposed,
    });
    expect(second.meshId).toBe(before + 1);
    expect(isDerivedMeshId(second.meshId)).toBe(false);
    const ids = await meshIds(pine());
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("never hands a deleted place's derived id to another", async () => {
    const offline = (await w.data.listStands(SERVICE, pine())).find((s) => s.meshId === proposed)!;
    await w.data.deleteStand(w.as('pat'), pine(), offline.id);
    const again = await w.data.createStand(w.as('pat'), pine(), {
      ...stand('Later'),
      meshId: proposed,
    });
    expect(again.meshId).not.toBe(proposed);
    expect(isDerivedMeshId(again.meshId)).toBe(false);
  });

  it('claims zone ids apart from stand ids', async () => {
    const made = await w.data.createZone(w.as('pat'), pine(), {
      name: 'Offline Zone',
      boundary: POLYGON,
      meshId: proposed,
    });
    expect(made.meshId).toBe(proposed);
  });
});

describe('a place made on a phone offline (derived mesh ids, @huntclub/shared meshIds.ts)', () => {
  it('lets one of two phones proposing the same id at once keep it', async () => {
    const both = derivedMeshId('00000000-0000-4000-8000-00000000d0b1');
    const made = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        w.data.createStand(w.as('pat'), pine(), { ...stand(`Race ${i}`), meshId: both }),
      ),
    );
    expect(made.filter((s) => s.meshId === both)).toHaveLength(1);
    const ids = await meshIds(pine());
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("refuses a proposal for a zone on another club's property, as any create", async () => {
    await expectCode(
      w.data.createZone(w.as('pat'), pine(), {
        name: 'Wrong Property',
        boundary: POLYGON,
        propertyId: (await w.data.listProperties(SERVICE, oak()))[0]!.id,
        meshId: derivedMeshId('00000000-0000-4000-8000-0000000a4ea0'),
      }),
      'invalid',
    );
  });
});
