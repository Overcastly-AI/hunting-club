// A phone's create sent again (createOnce, newPlaces.ts): the place's own id from the phone is its
// idempotency key, so a retry (a lost response, two syncs at once) never saves a second place
// under another mesh id.
import { derivedMeshId, isDerivedMeshId } from '@huntclub/shared';
import { SERVICE } from '../index';
import { POLYGON, World, box, expectCode } from '../testing/world';

let w: World;
beforeEach(async () => {
  w = await World.seedTwoClubs();
});
afterEach(() => w.destroy());

const pine = () => w.club('Pine Hollow');
const PHONE_ID = '00000000-0000-4000-8000-00000000f0e1';
/** A stand as the app's outbox sends it: its own id and the mesh id derived from it. */
const phoneStand = (name = 'Field Blind') => ({
  id: PHONE_ID,
  meshId: derivedMeshId(PHONE_ID),
  name,
  type: 'ladder' as const,
  lat: 40,
  lon: -90,
});
const standsNamed = async (name: string) =>
  (await w.data.listStands(SERVICE, pine())).filter((s) => s.name === name);

it("keeps the phone's id, and a create sent again returns the stand as saved", async () => {
  const first = await w.data.createStand(w.as('pat'), pine(), phoneStand());
  expect(first).toMatchObject({ id: PHONE_ID, meshId: derivedMeshId(PHONE_ID) });
  const again = await w.data.createStand(w.as('pat'), pine(), phoneStand());
  expect(again).toEqual(first);
  expect(await standsNamed('Field Blind')).toHaveLength(1);
});

it('saves one stand when the same create arrives twice at once', async () => {
  const made = await Promise.all([
    w.data.createStand(w.as('pat'), pine(), phoneStand()),
    w.data.createStand(w.as('pat'), pine(), phoneStand()),
    w.data.createStand(w.as('pat'), pine(), phoneStand()),
  ]);
  expect(new Set(made.map((s) => s.id))).toEqual(new Set([PHONE_ID]));
  expect(made.every((s) => s.meshId === derivedMeshId(PHONE_ID))).toBe(true);
  const saved = await standsNamed('Field Blind');
  expect(saved).toHaveLength(1);
  expect(isDerivedMeshId(saved[0]!.meshId)).toBe(true);
});

it('never makes a deleted stand again from a late retry of its create', async () => {
  await w.data.createStand(w.as('pat'), pine(), phoneStand());
  await w.data.deleteStand(w.as('pat'), pine(), PHONE_ID);
  await expectCode(w.data.createStand(w.as('pat'), pine(), phoneStand()), 'not_found');
  expect(await standsNamed('Field Blind')).toEqual([]);
});

it('still checks who may write before anything else', async () => {
  await w.data.createStand(w.as('pat'), pine(), phoneStand());
  // An admin of another club cannot read the stand by sending its id.
  await expectCode(w.data.createStand(w.as('ada'), pine(), phoneStand()), 'no_club_access');
});

it('the same id in another club is another stand', async () => {
  const oak = w.club('Oak Ridge');
  await w.data.createStand(w.as('pat'), pine(), phoneStand());
  const theirs = await w.data.createStand(w.as('ada'), oak, phoneStand('Oak Blind'));
  expect(theirs).toMatchObject({ id: PHONE_ID, clubId: oak, name: 'Oak Blind' });
});

it('creates zones and properties once', async () => {
  const zone = { id: PHONE_ID, meshId: derivedMeshId(PHONE_ID), name: 'Creek', boundary: POLYGON };
  const firstZone = await w.data.createZone(w.as('pat'), pine(), zone);
  expect(await w.data.createZone(w.as('pat'), pine(), zone)).toEqual(firstZone);
  expect((await w.data.listZones(SERVICE, pine())).filter((z) => z.id === PHONE_ID)).toHaveLength(
    1,
  );

  const property = { ...zone, name: 'East Lease', boundary: box(-80, 40) };
  const [firstProperty, raced] = await Promise.all([
    w.data.createProperty(w.as('pat'), pine(), property),
    w.data.createProperty(w.as('pat'), pine(), property),
  ]);
  expect(raced).toEqual(firstProperty);
  expect(
    (await w.data.listProperties(SERVICE, pine())).filter((p) => p.name === 'East Lease'),
  ).toHaveLength(1);
});

it('the web admin sends no id: the club API makes one', async () => {
  const { id: _phone, meshId: _derived, ...web } = phoneStand('Web Stand');
  const made = await w.data.createStand(w.as('pat'), pine(), web);
  expect(made.id).not.toBe(PHONE_ID);
  expect(isDerivedMeshId(made.meshId)).toBe(false);
});

it('refuses an id that is not a UUID', async () => {
  await expectCode(
    w.data.createStand(w.as('pat'), pine(), { ...phoneStand(), id: 'STAND#x' }),
    'invalid',
  );
});
