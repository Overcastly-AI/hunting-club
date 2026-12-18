// The zone rule (zoneProblem), where a point is (placeAt), and the editors' snapping
// (docs/SPEC.md "Properties, zones and location privacy", Milestone 16).
import type { Ring } from '../../tiles/maps';
import { pointOnShape, propertyLinePolygon, shapesOverlap } from '../../map/propertyLine';
import {
  FIX_THIS_ZONE,
  fixThisZoneNote,
  placeAt,
  standZoneId,
  suggestedZoneName,
  ZONE_PROBLEMS,
  zoneFindings,
  zoneHome,
  zoneOnGround,
  zoneProblem,
  zoneProblemWords,
  zoneSnapTargets,
} from '../zones';
import { snapCorner, snapDrawAction, ZONE_SNAP_METRES } from '../zoneSnap';

/** A box from (west, south), `w` by `h` degrees, as a closed polygon. */
const box = (west: number, south: number, w: number, h = w) =>
  propertyLinePolygon([
    [west, south],
    [west + w, south],
    [west + w, south + h],
    [west, south + h],
  ] satisfies Ring);

/** Home Farm: 0.01° square at (-90, 40), about 210 acres. */
const property = { id: 'home', meshId: 1, name: 'Home Farm', boundary: box(-90, 40, 0.01) };
const zone = (name: string, boundary: ReturnType<typeof box>, meshId = 1) => ({
  id: name,
  meshId,
  name,
  boundary,
  propertyId: 'home',
});

const west = zone('West', box(-90, 40, 0.005, 0.01));

const cases: [string, ReturnType<typeof box>, ReturnType<typeof zoneProblem>][] = [
  ['inside the line', box(-89.995, 40.002, 0.002), null],
  ['on the line (sharing its sides and corner)', box(-89.995, 40, 0.005), null],
  ['the whole property', box(-90, 40, 0.01), { problem: 'overlapsZone', name: 'West' }],
  [
    'crossing the line',
    box(-89.994, 40.008, 0.004),
    { problem: 'outsideProperty', name: 'Home Farm' },
  ],
  ['wholly outside', box(-89.95, 40.002, 0.002), { problem: 'outsideProperty', name: 'Home Farm' }],
  [
    'overlapping a neighbour',
    box(-89.996, 40.002, 0.002),
    { problem: 'overlapsZone', name: 'West' },
  ],
  ['touching a neighbour along a side', box(-89.995, 40.002, 0.002), null],
  ['meeting a neighbour at a corner only', box(-89.995, 40.01 - 0.002, 0.002), null],
  ['apart from it (a gap)', box(-89.994, 40.002, 0.002), null],
  [
    'identical to a neighbour',
    box(-90, 40, 0.005, 0.01),
    { problem: 'overlapsZone', name: 'West' },
  ],
  ['inside a neighbour', box(-89.999, 40.002, 0.002), { problem: 'overlapsZone', name: 'West' }],
];

describe('zoneProblem: inside its property, no overlaps, gaps allowed', () => {
  it.each(cases)('%s', (_, boundary, expected) => {
    expect(zoneProblem({ boundary }, property, [west])).toEqual(expected);
  });

  it('checks the shape first, and a zone with no property line around it', () => {
    const bowTie = propertyLinePolygon([
      [-89.995, 40.002],
      [-89.993, 40.004],
      [-89.993, 40.002],
      [-89.995, 40.004],
    ]);
    expect(zoneProblem({ boundary: bowTie }, property, [])).toEqual({ problem: 'crosses' });
    expect(zoneProblem({ boundary: box(-89.995, 40.002, 0.002) }, undefined, [])).toEqual({
      problem: 'noProperty',
    });
  });

  it('compares at 1e-7°: a corner a hair (under the mesh step) past a shared side still touches', () => {
    const hair = 0.00000004;
    expect(zoneProblem({ boundary: box(-89.995 - hair, 40.002, 0.002) }, property, [west])).toBe(
      null,
    );
    expect(
      zoneProblem({ boundary: box(-89.995 - 0.000001, 40.002, 0.002) }, property, [west]),
    ).toEqual({ problem: 'overlapsZone', name: 'West' });
  });

  it('words each problem for the editors and the club API', () => {
    expect(zoneProblemWords({ problem: 'overlapsZone', name: 'North 40' })).toBe(
      'This zone overlaps “North 40”. Zones may touch along a side but never share ground: move the corners off it.',
    );
    expect(zoneProblemWords({ problem: 'outsideProperty', name: 'Home Farm' })).toBe(
      'This zone goes outside the Home Farm property line. Keep every corner inside the line (on it is fine).',
    );
    expect(zoneProblemWords({ problem: 'tooFewPoints' })).toBe('A zone needs at least 3 corners.');
    expect(ZONE_PROBLEMS.noProperty()).toContain('not on a property yet');
  });
});

const second = { id: 'lease', meshId: 2, name: 'Lease', boundary: box(-89.98, 40, 0.01) };

const westPlaceAtWhere = zone('West', box(-90, 40, 0.005, 0.01), 7);

const east = zone('East', box(-89.995, 40, 0.005, 0.01), 3);

const places = [property, second];

const zones = [westPlaceAtWhere, east];

describe('placeAt: where a point is', () => {
  it('inside a zone of a property', () => {
    expect(placeAt([-89.998, 40.005], places, zones)).toEqual({
      propertyId: 'home',
      zoneId: 'West',
    });
    expect(placeAt([-89.975, 40.005], places, zones)).toEqual({ propertyId: 'lease' });
  });

  it('on a line counts as inside: the property line and a zone edge', () => {
    expect(placeAt([-90, 40.005], places, zones)).toEqual({ propertyId: 'home', zoneId: 'West' });
    expect(placeAt([-90, 40], places, zones)).toEqual({ propertyId: 'home', zoneId: 'West' });
  });

  it('on a side two zones share, the lower mesh id wins (every phone agrees)', () => {
    expect(placeAt([-89.995, 40.005], places, zones)).toEqual({
      propertyId: 'home',
      zoneId: 'East',
    });
    expect(placeAt([-89.995, 40.005], places, [east, westPlaceAtWhere])).toEqual({
      propertyId: 'home',
      zoneId: 'East',
    });
  });

  it('on the property in no zone, and off every property', () => {
    expect(placeAt([-89.998, 40.005], places, [east])).toEqual({ propertyId: 'home' });
    expect(placeAt([-89.5, 40.5], places, zones)).toEqual({});
  });

  it('leaves inactive places out', () => {
    expect(
      placeAt(
        [-89.998, 40.005],
        [{ ...property, active: false }],
        [{ ...westPlaceAtWhere, active: false }],
      ),
    ).toEqual({});
  });

  it('gives a stand the zone it stands in (standZoneId), none off every zone', () => {
    expect(standZoneId({ lat: 40.005, lon: -89.998 }, zones)).toBe('West');
    expect(standZoneId({ lat: 40.005, lon: -89.975 }, zones)).toBeUndefined();
  });
});

describe('placeAt: where a point is', () => {
  it('works on mesh ids as well as UUIDs (the radio sends mesh ids)', () => {
    const byMesh = [{ ...property, id: 1 }];
    expect(
      placeAt([-89.998, 40.005], byMesh, [{ ...westPlaceAtWhere, id: 7, propertyId: 1 }]),
    ).toEqual({
      propertyId: 1,
      zoneId: 7,
    });
  });
});

describe("a zone's property (zoneHome) and the ground check (zoneOnGround)", () => {
  const second = { id: 'lease', meshId: 2, name: 'Lease', boundary: box(-89.99, 40, 0.01) };

  it('is the property holding most of its corners', () => {
    expect(zoneHome(box(-89.995, 40.002, 0.002), [property, second])?.id).toBe('home');
    expect(zoneHome(box(-89.985, 40.002, 0.002), [property, second])?.id).toBe('lease');
    expect(zoneHome(box(-89.5, 40.5, 0.002), [property, second])).toBeUndefined();
  });

  it('refuses a zone off every property, or with no property yet', () => {
    expect(zoneOnGround({ boundary: box(-89.5, 40.5, 0.002) }, [property], []).found).toEqual({
      problem: 'outsideProperty',
    });
    expect(zoneOnGround({ boundary: box(-89.5, 40.5, 0.002) }, [], []).found).toEqual({
      problem: 'noProperty',
    });
  });
});

describe('zones saved before the rule are kept and flagged (zoneFindings)', () => {
  it('flags both of two overlapping zones, and one outside the line, never a good one', () => {
    const a = zone('A', box(-89.998, 40.002, 0.003), 1);
    const b = zone('B', box(-89.996, 40.002, 0.003), 2);
    const out = zone('Out', box(-89.994, 40.008, 0.004), 3);
    const fine = zone('Fine', box(-89.99 - 0.002, 40.0, 0.001), 4);
    const found = zoneFindings([property], [a, b, out, fine]);
    expect(found.get('A')).toEqual({ problem: 'overlapsZone', name: 'B' });
    expect(found.get('B')).toEqual({ problem: 'overlapsZone', name: 'A' });
    expect(found.get('Out')).toEqual({ problem: 'outsideProperty', name: 'Home Farm' });
    expect(found.has('Fine')).toBe(false);
    expect(FIX_THIS_ZONE).toBe('Fix this zone');
    expect(fixThisZoneNote(found.get('Out')!)).toBe(
      'Fix this zone: This zone goes outside the Home Farm property line. Keep every corner inside the line (on it is fine).',
    );
  });
});

describe('a new zone’s suggested name', () => {
  it('is the next free "Zone N"', () => {
    expect(suggestedZoneName([])).toBe('Zone 1');
    expect(suggestedZoneName([{ name: 'Creek bottom' }])).toBe('Zone 2');
    expect(suggestedZoneName([{ name: 'Zone 2' }, { name: 'Zone 3' }])).toBe('Zone 4');
  });
});

const westSnappingCorner = zone('West', box(-90, 40, 0.005, 0.01));

const targets = zoneSnapTargets([property], [westSnappingCorner]);

/** Metres to degrees of longitude at 40° N. */
const lonDegrees = (metres: number) => metres / (111_320 * Math.cos((40 * Math.PI) / 180));

describe('snapping a corner onto a neighbour or the property line', () => {
  it(`snaps within ${ZONE_SNAP_METRES} m of a neighbour's corner onto it`, () => {
    expect(snapCorner([-89.995 + lonDegrees(2), 40.01 - 0.00001], targets)).toEqual([
      -89.995, 40.01,
    ]);
  });

  it("snaps onto a neighbour's side, on the grid and never inside it", () => {
    const snapped = snapCorner([-89.995 + lonDegrees(2), 40.004321], targets);
    expect(pointOnShape(snapped, westSnappingCorner.boundary)).not.toBe('inside');
    expect(Math.abs(snapped[0] + 89.995)).toBeLessThan(2e-7);
    expect(snapped[1]).toBeCloseTo(40.004321, 6);
  });

  it('snaps onto the property line, never outside it', () => {
    const snapped = snapCorner([-89.99 - lonDegrees(1), 40.004321], targets);
    expect(pointOnShape(snapped, property.boundary)).not.toBe('outside');
    expect(Math.abs(snapped[0] + 89.99)).toBeLessThan(2e-7);
  });

  it('leaves a corner farther off where it is', () => {
    const far: [number, number] = [-89.995 + lonDegrees(5), 40.004];
    expect(snapCorner(far, targets)).toEqual(far);
  });

  it("snaps the editors' added and moved corners, and leaves every other step alone", () => {
    const near: [number, number] = [-89.995 + lonDegrees(2), 40.01 - 0.00001];
    expect(snapDrawAction({ type: 'add', at: near }, targets)).toEqual({
      type: 'add',
      at: [-89.995, 40.01],
    });
    expect(snapDrawAction({ type: 'move', index: 2, to: near, record: true }, targets)).toEqual({
      type: 'move',
      index: 2,
      to: [-89.995, 40.01],
      record: true,
    });
    expect(snapDrawAction({ type: 'undo' }, targets)).toEqual({ type: 'undo' });
  });
});

describe('snapping a corner onto a neighbour or the property line', () => {
  it('makes neighbours drawn by hand meet without overlapping', () => {
    const near = lonDegrees(1.5);
    const corners = (
      [
        [-89.995 - near, 40.002],
        [-89.992, 40.002],
        [-89.992, 40.004],
        [-89.995 + near, 40.004],
      ] as [number, number][]
    ).map((c) => snapCorner(c, targets));
    const drawn = propertyLinePolygon(corners);
    expect(shapesOverlap(drawn, westSnappingCorner.boundary)).toBe(false);
    expect(zoneProblem({ boundary: drawn }, property, [westSnappingCorner])).toBeNull();
  });
});
