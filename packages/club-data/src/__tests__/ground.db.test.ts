// deletePlaceItem (ground.ts): one property or zone item deleted on the club's ground as read.
import { SERVICE } from '../index';
import { createCtx } from '../db';
import { deletePlaceItem } from '../repository/ground';
import { expectCode, World } from '../testing/world';

let w: World;
const oak = () => w.club('Oak Ridge');
const ctx = () => createCtx({ client: w.raw, tableName: w.tableName, now: w.clock.now });
const zoneIds = async () => (await w.data.listZones(SERVICE, oak())).map((z) => z.id);
const propertyIds = async () => (await w.data.listProperties(SERVICE, oak())).map((p) => p.id);

beforeEach(async () => {
  w = await World.seedTwoClubs();
});
afterEach(() => w.destroy());

describe('deletePlaceItem', () => {
  it('is refused to anyone but an admin of the club, and then deletes nothing', async () => {
    const [zoneId] = await zoneIds();
    await expectCode(deletePlaceItem(ctx(), w.as('max'), oak(), 'zone', zoneId!), 'forbidden');
    await expectCode(deletePlaceItem(ctx(), w.as('pat'), oak(), 'zone', zoneId!), 'no_club_access');
    expect(await zoneIds()).toEqual([zoneId]);
  });

  it('deletes the zone or the property it names', async () => {
    const [zoneId] = await zoneIds();
    await deletePlaceItem(ctx(), w.as('ada'), oak(), 'zone', zoneId!);
    expect(await zoneIds()).toEqual([]);
    expect(await propertyIds()).toEqual([w.property('Home Farm')]);

    await deletePlaceItem(ctx(), w.as('ada'), oak(), 'property', w.property('Home Farm'));
    expect(await propertyIds()).toEqual([]);
  });

  it('is not found for a place that is not there', async () => {
    await expectCode(deletePlaceItem(ctx(), w.as('ada'), oak(), 'zone', 'missing'), 'not_found');
  });
});
