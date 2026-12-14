// Who is in which stand and zone, from the check-ins heard over the mesh.
import { CheckInMode } from '@huntclub/mesh';

import { openClubStands, occupiedZones, takenZone, withOccupancy } from '../occupancy';
import { sortStands, standTaken } from '../placement';
import {
  CHECK_IN_HERE,
  CLUB_STANDS,
  CLUB_ZONES,
  CREEK_BOTTOM,
  HUNTER_NAMES,
  MY_NODE,
  NORTH_40,
  heardOccupancy,
} from '../../test-utils/checkInFixtures';

// CLUB_ZONES: Creek Bottom holds Creek Stand (taken in the club's list) and Oak Ridge; North 40
// holds Pond Box. A zone-only CheckIn names the zone, never a stand.
const [SAM, RUTH] = [...HUNTER_NAMES.keys()] as [number, number];
const { nameOf } = heardOccupancy();
const club = { stands: CLUB_STANDS, zones: CLUB_ZONES };
const samZoneOnly = { node: SAM, share: 'zone' as const, zoneId: CREEK_BOTTOM };
const stands = (checkIns: Parameters<typeof withOccupancy>[1], me?: number) =>
  withOccupancy(CLUB_STANDS, checkIns, nameOf, CLUB_ZONES, me).map((s) => [
    s.name,
    standTaken(s),
    s.occupiedBy,
  ]);

describe('withOccupancy', () => {
  // CLUB_STANDS: Pond Box (2) and Oak Ridge (1) open; Creek Stand (3) taken in the club's list.
  const occupied = (checkIns: { node: number; standId?: number }[]) =>
    withOccupancy(CLUB_STANDS, checkIns, nameOf).map((s) => [s.name, s.occupiedBy]);

  it('names who is in a stand from the check-ins heard over the mesh', () => {
    expect(occupied([{ node: SAM, standId: 2 }])).toEqual([
      ['Pond Box', 'Sam L.'],
      ['Creek Stand', 'Dale B.'],
      ['Oak Ridge', undefined],
    ]);
  });

  it('takes no stand for a hunter at a spot, in a zone or on the move', () => {
    expect(occupied([{ node: SAM }, { node: RUTH }])).toEqual(occupied([]));
  });

  it("keeps the club list's name for a stand it already gives someone", () => {
    expect(occupied([{ node: RUTH, standId: 3 }])[1]).toEqual(['Creek Stand', 'Dale B.']);
  });

  it('agrees with the open stands on the map and the board, and the list sorts taken ones last', () => {
    const checkIns = [{ node: SAM, standId: 1 }];
    const stands = withOccupancy(CLUB_STANDS, checkIns, nameOf);
    expect(openClubStands(CLUB_STANDS, checkIns)).toEqual(stands.filter((s) => !s.occupiedBy));
    expect(sortStands(stands, undefined).map((s) => s.occupiedBy !== undefined)).toEqual([
      false,
      true,
      true,
    ]);
  });
});

describe('occupied zones under Zone only (owner rule 2026-12-08)', () => {
  it("takes every stand in a zone-only hunter's zone, with no name on it", () => {
    expect(stands([samZoneOnly])).toEqual([
      ['Pond Box', false, undefined],
      ['Creek Stand', true, 'Dale B.'],
      ['Oak Ridge', true, undefined],
    ]);
    expect(openClubStands(CLUB_STANDS, [samZoneOnly], CLUB_ZONES).map((s) => s.name)).toEqual([
      'Pond Box',
    ]);
  });

  it('changes nothing under Exact: a hunter sharing exact takes only their own stand', () => {
    const exact = [
      { node: SAM, share: 'exact' as const, zoneId: CREEK_BOTTOM, standId: 2 },
      { node: RUTH, zoneId: CREEK_BOTTOM }, // an older app: exact
    ];
    expect(occupiedZones(exact).size).toBe(0);
    expect(stands(exact)).toEqual(
      withOccupancy(CLUB_STANDS, exact, nameOf).map((s) => [s.name, standTaken(s), s.occupiedBy]),
    );
    expect(stands(exact)[0]).toEqual(['Pond Box', true, 'Sam L.']);
    expect(stands(exact)[2]).toEqual(['Oak Ridge', false, undefined]);
  });

  it('never takes a zone from us for our own zone-only check-in', () => {
    const mine = { ...samZoneOnly, node: MY_NODE };
    expect(occupiedZones([mine], MY_NODE).size).toBe(0);
    expect(stands([mine], MY_NODE)[2]).toEqual(['Oak Ridge', false, undefined]);
  });

  it('refuses a stand, the zone or a spot in an occupied zone, naming who is there', () => {
    const refused = (draft: Parameters<typeof takenZone>[0]) =>
      takenZone(draft, club, [samZoneOnly], nameOf, MY_NODE);
    const creek = {
      zoneId: CREEK_BOTTOM,
      name: 'Creek Bottom',
      hunters: [{ node: SAM, name: 'Sam L.' }],
    };
    expect(refused({ mode: CheckInMode.Stand, standId: 1 })).toEqual(creek);
    expect(refused({ mode: CheckInMode.Zone, zoneId: CREEK_BOTTOM })).toEqual(creek);
    expect(refused({ mode: CheckInMode.Spot, pin: CHECK_IN_HERE })).toEqual(creek);
    // Elsewhere, and on the move (it takes no zone): not refused.
    expect(refused({ mode: CheckInMode.Stand, standId: 2 })).toBeUndefined();
    expect(refused({ mode: CheckInMode.Zone, zoneId: NORTH_40 })).toBeUndefined();
    expect(refused({ mode: CheckInMode.Moving, pin: CHECK_IN_HERE })).toBeUndefined();
  });
});

describe('occupied zones under Zone only (owner rule 2026-12-08)', () => {
  it('refuses nothing under Exact, where a hunter takes only their stand', () => {
    const exact = [{ node: SAM, share: 'exact' as const, zoneId: CREEK_BOTTOM }];
    for (const draft of [
      { mode: CheckInMode.Stand, standId: 1 },
      { mode: CheckInMode.Zone, zoneId: CREEK_BOTTOM },
      { mode: CheckInMode.Spot, pin: CHECK_IN_HERE },
    ])
      expect(takenZone(draft, club, exact, nameOf, MY_NODE)).toBeUndefined();
  });
});
