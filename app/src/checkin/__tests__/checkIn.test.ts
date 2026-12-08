import { propertyLinePolygon } from '@huntclub/shared';
import { CORE_CONFIG, type CheckInController } from '@huntclub/core';
import { CheckInMode } from '@huntclub/mesh';

import { describeDelivery, type CheckInRadio } from '../CheckInRadio';
import { checkInChoices } from '../modes';
import { overdueNote } from '../overdueNote';
import {
  clubPlaceNames,
  draftOf,
  isNewPlacement,
  openClubStands,
  placementFrom,
  sortStands,
  withOccupancy,
  zoneHere,
  type ClubStand,
} from '../placement';
import { CLUB_STANDS, HUNTER_NAMES, heardOccupancy } from '../../test-utils/checkInFixtures';
import { placeLabel } from '../../map/labels';
import { placeOf } from '../../map/place';

// Compile-time check: core's controller is what RadioProvider will pass.
type Fits<T, U extends T> = U;
export type ControllerFits = Fits<CheckInRadio['checkIns'], CheckInController>;

const HERE = { lat: 40.79, lon: -77.86 };

describe('check-in choices', () => {
  it('offers Right here and On the move to free parties: no stand needed', () => {
    expect(checkInChoices(false).map((c) => c.label)).toEqual(['Right here', 'On the move']);
  });

  it('adds At a stand and In a zone for clubs, first, in the design’s order', () => {
    expect(checkInChoices(true).map((c) => c.label)).toEqual([
      'At a stand',
      'In a zone',
      'Right here',
      'On the move',
    ]);
  });
});

describe('placementFrom', () => {
  it('needs your location for a spot and keeps an optional name', () => {
    expect(placementFrom({ mode: CheckInMode.Spot })).toEqual({
      ok: false,
      missing: 'Waiting for your location',
    });
    expect(placementFrom({ mode: CheckInMode.Spot, pin: HERE, spotName: '  Big Oak ' })).toEqual({
      ok: true,
      placement: { mode: CheckInMode.Spot, pin: HERE, name: 'Big Oak' },
    });
    expect(placementFrom({ mode: CheckInMode.Spot, pin: HERE, spotName: '   ' })).toEqual({
      ok: true,
      placement: { mode: CheckInMode.Spot, pin: HERE },
    });
  });

  it('lets you go On the move with or without a location', () => {
    expect(placementFrom({ mode: CheckInMode.Moving })).toEqual({
      ok: true,
      placement: { mode: CheckInMode.Moving },
    });
    expect(placementFrom({ mode: CheckInMode.Moving, pin: HERE })).toEqual({
      ok: true,
      placement: { mode: CheckInMode.Moving, pin: HERE },
    });
  });

  it('asks for a stand or zone in club modes', () => {
    expect(placementFrom({ mode: CheckInMode.Stand })).toEqual({
      ok: false,
      missing: 'Pick a stand',
    });
    expect(placementFrom({ mode: CheckInMode.Zone })).toEqual({
      ok: false,
      missing: 'Pick a zone',
    });
    expect(placementFrom({ mode: CheckInMode.Stand, standId: 4 })).toEqual({
      ok: true,
      placement: { mode: CheckInMode.Stand, standId: 4 },
    });
  });

  it('names our own check-in the way the map does', () => {
    const result = placementFrom({ mode: CheckInMode.Spot, pin: HERE, spotName: 'Big Oak' });
    if (!result.ok) throw new Error('expected a placement');
    expect(placeLabel(placeOf(result.placement))).toBe('Big Oak');
    expect(placeLabel(placeOf({ mode: CheckInMode.Moving }))).toBe('On the move');
  });
});

describe('sortStands', () => {
  const stand = (meshId: number, lat: number, occupiedBy?: string): ClubStand => ({
    meshId,
    name: `Stand ${meshId}`,
    position: { lat, lon: HERE.lon },
    ...(occupiedBy ? { occupiedBy } : {}),
  });

  it('puts the nearest open stand first and occupied stands last', () => {
    const sorted = sortStands([stand(1, 40.9), stand(2, 40.795, 'Dale'), stand(3, 40.8)], HERE);
    expect(sorted.map((s) => s.meshId)).toEqual([3, 1, 2]);
  });
});

describe('zoneHere: the zone In a zone suggests', () => {
  const box = (west: number) =>
    propertyLinePolygon([
      [west, 40],
      [west + 0.01, 40],
      [west + 0.01, 40.01],
      [west, 40.01],
    ]);
  const zones = [
    { meshId: 7, name: 'Creek bottom', boundary: box(-90) },
    { meshId: 3, name: 'Zone 3', boundary: box(-89.99) },
    { meshId: 5, name: 'Unshaped' },
  ];

  it('is the zone you stand in, the lower mesh id on a side two share, none off every zone', () => {
    expect(zoneHere(zones, { lat: 40.005, lon: -89.995 })).toBe(7);
    expect(zoneHere(zones, { lat: 40.005, lon: -89.99 })).toBe(3);
    expect(zoneHere(zones, { lat: 41, lon: -89 })).toBeUndefined();
    expect(zoneHere(zones, undefined)).toBeUndefined();
  });
});

describe('withOccupancy', () => {
  // CLUB_STANDS: Pond Box (2) and Oak Ridge (1) open; Creek Stand (3) taken in the club's list.
  const [SAM, RUTH] = [...HUNTER_NAMES.keys()] as [number, number];
  const { nameOf } = heardOccupancy();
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

describe('overdueNote', () => {
  const nov30 = new Date(2026, 10, 30, 7, 0).getTime();

  it('says the overdue time from sunset plus grace, and gives the time to draw in ink', () => {
    const note = overdueNote(nov30, HERE, 30, 'party');
    expect(note.text).toMatch(
      /^If you haven’t checked out by \d{1,2}:\d{2} PM, your party gets an overdue alert\. That is sunset plus 30 minutes\.$/,
    );
    expect(note.time).toMatch(/^\d{1,2}:\d{2} PM$/);
    expect(note.text).toContain(note.time);
  });

  it('falls back to words when your location is unknown, and names the club', () => {
    expect(overdueNote(nov30, undefined, CORE_CONFIG.overdue.graceMinutes, 'club')).toEqual({
      text: 'If you haven’t checked out by sunset plus 30 minutes, club members get an overdue alert.',
      time: null,
    });
  });

  it('never mentions legal shooting hours, first light or last light', () => {
    expect(overdueNote(nov30, HERE, 30, 'party').text).not.toMatch(/shooting|legal|light/i);
  });
});

describe('describeDelivery', () => {
  it('says plainly whether the radio sent it', () => {
    expect(describeDelivery({ status: 'sent' }, 'Checked in')).toEqual({
      tone: 'ok',
      text: 'Checked in',
    });
    expect(describeDelivery({ status: 'acked', by: 1, implicit: true }, 'Checked out').tone).toBe(
      'ok',
    );
    expect(describeDelivery({ status: 'timeout' }, 'Checked in').tone).toBe('problem');
    expect(
      describeDelivery({ status: 'failed', code: 1, reason: 'x', problem: 'radio' }, 'Checked in')
        .text,
    ).toMatch(/radio/);
  });
});

describe('changing a check-in', () => {
  const stand = { mode: CheckInMode.Stand, standId: 1 } as const;
  const spot = { mode: CheckInMode.Spot, pin: HERE, name: 'Big Oak' } as const;

  it('opens Check In on the open check-in', () => {
    expect(draftOf({ ...stand, pin: HERE })).toEqual({ mode: CheckInMode.Stand, standId: 1 });
    expect(draftOf({ mode: CheckInMode.Zone, zoneId: 9 })).toEqual({
      mode: CheckInMode.Zone,
      zoneId: 9,
    });
    expect(draftOf(spot)).toEqual({ mode: CheckInMode.Spot, spotName: 'Big Oak' });
    expect(draftOf({ mode: CheckInMode.Moving, pin: HERE })).toEqual({ mode: CheckInMode.Moving });
    // The draft rebuilds the same check-in (a spot once its pin is known again).
    for (const placement of [stand, spot, { mode: CheckInMode.Moving } as const]) {
      const again = placementFrom({ ...draftOf(placement), pin: HERE });
      expect(again.ok && isNewPlacement(again.placement, placement)).toBe(false);
    }
  });

  it('is a change only for another mode, stand, zone, or spot name or place', () => {
    expect(isNewPlacement(stand, stand)).toBe(false);
    expect(isNewPlacement({ ...stand, pin: HERE }, stand)).toBe(false);
    expect(isNewPlacement({ ...stand, standId: 2 }, stand)).toBe(true);
    expect(isNewPlacement({ mode: CheckInMode.Moving }, stand)).toBe(true);
    expect(
      isNewPlacement({ mode: CheckInMode.Zone, zoneId: 9 }, { mode: CheckInMode.Zone, zoneId: 9 }),
    ).toBe(false);
    expect(
      isNewPlacement({ mode: CheckInMode.Zone, zoneId: 8 }, { mode: CheckInMode.Zone, zoneId: 9 }),
    ).toBe(true);
    expect(isNewPlacement(spot, spot)).toBe(false);
    expect(isNewPlacement({ ...spot, name: 'Creek' }, spot)).toBe(true);
    expect(isNewPlacement({ ...spot, pin: { lat: 40.8, lon: -77.86 } }, spot)).toBe(true);
    expect(
      isNewPlacement({ mode: CheckInMode.Moving, pin: HERE }, { mode: CheckInMode.Moving }),
    ).toBe(false);
  });

  it('names the club’s stands and zones for placeOf; a free party has none', () => {
    const names = clubPlaceNames({
      stands: [{ meshId: 1, name: 'Oak Ridge', position: HERE }],
      zones: [{ meshId: 9, name: 'North 40' }],
    });
    expect(placeLabel(placeOf(stand, names))).toBe('Oak Ridge');
    expect(placeLabel(placeOf({ mode: CheckInMode.Zone, zoneId: 9 }, names))).toBe('North 40');
    expect(placeLabel(placeOf(stand, clubPlaceNames(undefined)))).toBe('Club stand');
  });
});
