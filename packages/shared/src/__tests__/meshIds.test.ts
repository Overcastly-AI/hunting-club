// The one rule for stand and zone mesh ids: counted by the club API, or derived from the UUID of
// a place made on a phone offline, in ranges that never overlap.
import { ZoneCreateSchema, StandCreateSchema, StandUpdateSchema } from '../club/club';
import { meshIdSchema, UINT32_MAX } from '../fields';
import {
  COUNTED_MESH_IDS,
  DERIVED_MESH_IDS,
  derivedMeshId,
  derivedMeshIdSchema,
  isDerivedMeshId,
} from '../meshIds';
import { TEST_SQUARE } from '../testing';
import { propertyLinePolygon } from '../map/propertyLine';

const ID = '00000000-0000-4000-8000-00000000beef';
const STAND = { name: 'Field Blind', type: 'ground_blind' as const, lat: 40, lon: -90 };

/** Deterministic UUID-shaped ids, for spread and collision checks. */
const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

describe('mesh id ranges', () => {
  it('split uint32 in two without a gap or an overlap', () => {
    expect(COUNTED_MESH_IDS.min).toBe(1);
    expect(DERIVED_MESH_IDS.min).toBe(COUNTED_MESH_IDS.max + 1);
    expect(DERIVED_MESH_IDS.max).toBe(UINT32_MAX);
    // Every id either range gives is a valid stored mesh id.
    for (const id of [COUNTED_MESH_IDS.min, COUNTED_MESH_IDS.max, DERIVED_MESH_IDS.min, UINT32_MAX])
      expect(meshIdSchema.safeParse(id).success).toBe(true);
  });

  it('tells a derived id from a counted one', () => {
    expect(isDerivedMeshId(1)).toBe(false);
    expect(isDerivedMeshId(COUNTED_MESH_IDS.max)).toBe(false);
    expect(isDerivedMeshId(DERIVED_MESH_IDS.min)).toBe(true);
    expect(isDerivedMeshId(UINT32_MAX)).toBe(true);
    expect(isDerivedMeshId(UINT32_MAX + 1)).toBe(false);
  });
});

describe('derivedMeshId', () => {
  it('is the same for the same UUID, whatever its case, on every phone', () => {
    expect(derivedMeshId(ID)).toBe(derivedMeshId(ID.toUpperCase()));
    // Pinned (32-bit FNV-1a, checked by hand): phones must agree on it, release after release.
    expect(derivedMeshId(ID)).toBe(3_720_415_547);
  });

  it('always lands in the derived range', () => {
    for (let n = 0; n < 2000; n += 1) {
      const id = derivedMeshId(uuid(n));
      expect(isDerivedMeshId(id)).toBe(true);
      expect(derivedMeshIdSchema.safeParse(id).success).toBe(true);
    }
  });

  it('rarely collides: none among 10,000 places (a club has dozens)', () => {
    const ids = new Set(Array.from({ length: 10_000 }, (_, n) => derivedMeshId(uuid(n))));
    expect(ids.size).toBe(10_000);
  });
});

describe('a proposed mesh id on create', () => {
  it('may be a derived id, on a new stand or zone only', () => {
    const meshId = derivedMeshId(ID);
    expect(StandCreateSchema.parse({ ...STAND, meshId }).meshId).toBe(meshId);
    const zone = { name: 'Food Plot', boundary: propertyLinePolygon(TEST_SQUARE), meshId };
    expect(ZoneCreateSchema.parse(zone).meshId).toBe(meshId);
    expect(StandCreateSchema.parse(STAND)).not.toHaveProperty('meshId');
    expect(StandUpdateSchema.safeParse({ meshId }).success).toBe(false);
  });

  it('is never a counted id (the club API alone counts those out)', () => {
    for (const meshId of [0, 1, 999, COUNTED_MESH_IDS.max, UINT32_MAX + 1, 2.5]) {
      expect(StandCreateSchema.safeParse({ ...STAND, meshId }).success).toBe(false);
    }
  });
});
