// A club's zones (docs/SPEC.md "Properties, zones and location privacy", Milestone 16): the shared
// zone rule refused in its own words, areas from before zones given their property (kept and
// flagged when they break the rule, never deleted), and writes on the club's ground as read.
import { DeleteCommand, GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import {
  ONE_OUTLINE,
  shapeAcres,
  ZONE_PROBLEMS,
  zoneFindings,
  zoneProblemWords,
} from '@huntclub/shared';
import { NOT_ONE_OUTLINE_SHAPES } from '@huntclub/shared/testing';
import { SERVICE } from '../index';
import { keys } from '../items';
import { World, box, expectCode, refusal } from '../testing/world';

let w: World;
const oak = () => w.club('Oak Ridge');

/** Home Farm is the triangle (-90, 40), (-90, 40.01), (-89.99, 40.01); its north-west corner: */
const corner = (i: number) => box(-90 + i * 0.001, 40.008, 0.001);
/** Stores a zone as an area was stored before zones: the same item and mesh id, no propertyId. */
async function storeAsArea(zone: { id: string; propertyId?: string | undefined }) {
  await w.raw.send(
    new DeleteCommand({ TableName: w.tableName, Key: keys.inClub(oak(), 'zone', zone.id) }),
  );
  const { propertyId: _p, ...area } = zone;
  await w.storeZoneFields(oak(), zone.id, area);
}
const north40 = async () =>
  (await w.data.listZones(SERVICE, oak())).find((z) => z.name === 'North 40')!;

beforeEach(async () => {
  w = await World.seedTwoClubs();
  // North 40 covers all of Home Farm; give it the north-west corner only.
  await w.data.updateZone(SERVICE, oak(), (await north40()).id, { boundary: corner(0) });
});
afterEach(() => w.destroy());

describe('the zone rule, refused in its own words', () => {
  it('takes a neighbour that touches along a side, and one with a gap', async () => {
    const touching = await w.data.createZone(w.as('ada'), oak(), {
      name: 'Zone 2',
      boundary: corner(1),
    });
    expect(touching).toMatchObject({ propertyId: w.property('Home Farm') });
    await w.data.createZone(w.as('ada'), oak(), {
      name: 'Zone 3',
      boundary: box(-89.997, 40.008, 0.0005),
    });
  });

  it('refuses an overlap, naming the zone', async () => {
    expect(
      await refusal(
        w.data.createZone(w.as('ada'), oak(), {
          name: 'Over',
          boundary: box(-89.9995, 40.0085, 0.001),
        }),
      ),
    ).toEqual({ code: 'invalid', message: ZONE_PROBLEMS.overlapsZone('North 40') });
  });

  it('refuses a zone crossing the property line, or off every property', async () => {
    expect(
      await refusal(
        w.data.createZone(w.as('ada'), oak(), {
          name: 'Out',
          boundary: box(-89.999, 40.009, 0.002),
        }),
      ),
    ).toEqual({ code: 'invalid', message: ZONE_PROBLEMS.outsideProperty('Home Farm') });
    expect(
      await refusal(
        w.data.createZone(w.as('ada'), oak(), { name: 'Far', boundary: box(-80, 30, 0.001) }),
      ),
    ).toEqual({ code: 'invalid', message: ZONE_PROBLEMS.outsideProperty() });
  });

  it('checks a redrawn zone against its neighbours, never against itself', async () => {
    const zone = await north40();
    const moved = await w.data.updateZone(w.as('ada'), oak(), zone.id, { boundary: corner(2) });
    expect(moved.boundary).toEqual(corner(2));
    await w.data.createZone(w.as('ada'), oak(), { name: 'Zone 2', boundary: corner(1) });
    expect(
      await refusal(w.data.updateZone(w.as('ada'), oak(), zone.id, { boundary: corner(1) })),
    ).toEqual({ code: 'invalid', message: ZONE_PROBLEMS.overlapsZone('Zone 2') });
  });
});

describe('the zone rule, refused in its own words', () => {
  it('refuses a property that is not the club’s', async () => {
    await expectCode(
      w.data.createZone(w.as('ada'), oak(), {
        name: 'Elsewhere',
        boundary: corner(1),
        propertyId: w.property('Pine Lease'),
      }),
      'invalid',
    );
  });

  it('refuses another club’s property on a zone that is off, too (created or edited)', async () => {
    const elsewhere = { propertyId: w.property('Pine Lease') };
    const off = { name: 'Off', boundary: corner(1), active: false };
    const refused = refusal(w.data.createZone(w.as('ada'), oak(), { ...off, ...elsewhere }));
    expect(await refused).toEqual({ code: 'invalid', message: 'property not found in this club' });
    const zone = await w.data.createZone(w.as('ada'), oak(), off);
    await expectCode(w.data.updateZone(w.as('ada'), oak(), zone.id, elsewhere), 'invalid');
    const zones = await w.data.listZones(SERVICE, oak());
    expect(zones.map((z) => z.propertyId)).not.toContain(elsewhere.propertyId);
  });
});

describe('areas from before zones', () => {
  it('get the property they lie in on the next read, once', async () => {
    const zone = await north40();
    await storeAsArea(zone);
    const reads = await Promise.all([1, 2, 3].map(() => w.data.listZones(w.as('max'), oak())));
    for (const zones of reads) {
      expect(zones.find((z) => z.id === zone.id)).toMatchObject({
        meshId: zone.meshId,
        propertyId: w.property('Home Farm'),
      });
    }
    const { Item } = await w.raw.send(
      new GetCommand({ TableName: w.tableName, Key: keys.inClub(oak(), 'zone', zone.id) }),
    );
    expect(Item?.propertyId).toBe(w.property('Home Farm'));
  });

  it('that break the rule are kept and flagged, never deleted; an edit must pass the rule', async () => {
    const a = await w.data.createZone(w.as('ada'), oak(), { name: 'A', boundary: corner(1) });
    // Stored before the rule: overlapping North 40.
    await w.storeZoneFields(oak(), a.id, { boundary: box(-89.9995, 40.0085, 0.001) });
    const zones = await w.data.listZones(w.as('ada'), oak());
    expect(zones.map((z) => z.name).sort()).toEqual(['A', 'North 40']);
    const properties = await w.data.listProperties(w.as('ada'), oak());
    const found = zoneFindings(properties, zones);
    expect(found.get(a.id)).toEqual({ problem: 'overlapsZone', name: 'North 40' });
    expect(
      await refusal(w.data.updateZone(w.as('ada'), oak(), a.id, { name: 'A renamed' })),
    ).toEqual({ code: 'invalid', message: zoneProblemWords(found.get(a.id)!) });
    // Fixed, or turned off, or deleted: all allowed.
    await w.data.updateZone(w.as('ada'), oak(), a.id, { active: false });
    await w.data.updateZone(w.as('ada'), oak(), a.id, { active: true, boundary: corner(1) });
    await w.data.deleteZone(w.as('ada'), oak(), a.id);
  });

  it('in a club with no property stay as they are until a line is drawn around them', async () => {
    const zone = await north40();
    await w.data.deleteProperty(SERVICE, oak(), w.property('Home Farm'));
    await storeAsArea(zone);
    const zones = await w.data.listZones(SERVICE, oak());
    expect(zones[0]).not.toHaveProperty('propertyId');
    expect(zoneFindings([], zones).get(zone.id)).toEqual({ problem: 'noProperty' });
    const lease = await w.data.createProperty(SERVICE, oak(), {
      name: 'New Line',
      boundary: box(-90.001, 39.999, 0.012),
    });
    expect((await w.data.listZones(SERVICE, oak()))[0]).toMatchObject({ propertyId: lease.id });
  });
});

describe('areas from before zones, a read beaten to the move', () => {
  it('a read that another read beat to the move gets what that one wrote', async () => {
    // Deterministic, unlike the race above: the other read moves the area just before this
    // read's transaction, which is then refused, so this read reads the area back.
    const zone = await north40();
    await storeAsArea(zone);
    w.interceptBefore(TransactWriteCommand, () => w.data.listZones(SERVICE, oak()));
    const zones = await w.data.listZones(w.as('max'), oak());
    expect(zones.find((z) => z.id === zone.id)?.propertyId).toBe(w.property('Home Farm'));
  });
});

describe("a property's zones", () => {
  it('a redrawn line may not leave one outside; another property’s zones do not count', async () => {
    await w.data.createProperty(SERVICE, oak(), { name: 'Lease', boundary: box(-89, 41, 0.01) });
    const lease = (await w.data.listProperties(SERVICE, oak())).find((p) => p.name === 'Lease')!;
    await w.data.createZone(SERVICE, oak(), { name: 'Lease 1', boundary: box(-89, 41, 0.002) });
    // Home Farm's redraw ignores the Lease's zone; the Lease's may not leave it out.
    await expectCode(
      w.data.updateProperty(SERVICE, oak(), lease.id, { boundary: box(-89, 41.005, 0.01) }),
      'invalid',
    );
  });
});

describe('one outline per zone (stored ones read as they are)', () => {
  it('refuses a hole or a second part on create and update, never echoing it', async () => {
    const zone = await north40();
    for (const boundary of NOT_ONE_OUTLINE_SHAPES) {
      const refused = { code: 'invalid', message: ONE_OUTLINE.problem };
      expect(
        await refusal(w.data.createZone(w.as('ada'), oak(), { name: 'Holed', boundary })),
      ).toEqual(refused);
      expect(await refusal(w.data.updateZone(w.as('ada'), oak(), zone.id, { boundary }))).toEqual(
        refused,
      );
    }
    expect((await north40()).boundary).toEqual(corner(0));
  });

  it('reads a stored zone with a hole or a second part, and measures it', async () => {
    const zone = await north40();
    for (const boundary of NOT_ONE_OUTLINE_SHAPES) {
      await w.storeZoneFields(oak(), zone.id, { boundary });
      const read = await north40();
      expect(read.boundary).toEqual(boundary);
      expect(shapeAcres(read.boundary)).toBeGreaterThan(0);
    }
  });
});
