// Log a harvest on the move: its zone is where the fresh fix is, the same fix as its pin (#518).
import type { OpenCheckIn, Placement } from '@huntclub/core';
import { CheckInMode, type LatLon } from '@huntclub/mesh';

import { clubPlaceNames } from '../../checkin/placement';
import { ON_THE_MOVE } from '../../map/labels';
import {
  CHECK_IN_HERE,
  CLUB_STANDS,
  CLUB_ZONES,
  CREEK_BOTTOM,
  IN_NORTH_40,
  NORTH_40,
} from '../../test-utils/checkInFixtures';
import { EMPTY_DRAFT, harvestFromDraft } from '../form';

const NOW = Date.UTC(2026, 11, 1, 12);
const draft = { ...EMPTY_DRAFT, species: 'Deer' };
const names = clubPlaceNames({ stands: CLUB_STANDS, zones: CLUB_ZONES });
const zones = () => CLUB_ZONES;

const openAt = (placement: Placement): OpenCheckIn => ({
  placement,
  messageId: 1,
  checkedInAt: NOW - 3_600_000,
  modeSince: NOW - 3_600_000,
});
/** Checked in on the move in Creek Bottom (at CHECK_IN_HERE). */
const movingInCreekBottom = openAt({
  mode: CheckInMode.Moving,
  pin: CHECK_IN_HERE,
  zoneId: CREEK_BOTTOM,
});
/** Logs the draft with the club's zones cached and `fix` the freshest fix (none: no fix). */
const logAt = (checkIn: OpenCheckIn, fix: LatLon | undefined) =>
  harvestFromDraft(draft, checkIn, NOW, { names, zones, here: () => fix });

describe('harvest form: on the move, the zone is where the fix is', () => {
  it('takes the zone the fix is in, not the check-in’s', () => {
    expect(logAt(movingInCreekBottom, IN_NORTH_40)).toMatchObject({
      pin: IN_NORTH_40,
      zoneMeshId: NORTH_40,
      placeLabel: `${ON_THE_MOVE} in North 40`,
    });
  });

  it('outside every zone: no zone, labelled as a harvest with no zone', () => {
    const harvest = logAt(movingInCreekBottom, { lat: 47, lon: -94 });
    expect(harvest).not.toHaveProperty('zoneMeshId');
    expect(harvest.placeLabel).toBe(ON_THE_MOVE);
  });

  it('with no fix, keeps the check-in’s pin and zone', () => {
    expect(logAt(movingInCreekBottom, undefined)).toMatchObject({
      pin: CHECK_IN_HERE,
      zoneMeshId: CREEK_BOTTOM,
      placeLabel: `${ON_THE_MOVE} in Creek Bottom`,
    });
  });

  it('a zone picked (In a zone) stays the hunter’s choice', () => {
    const inCreekBottom = openAt({ mode: CheckInMode.Zone, zoneId: CREEK_BOTTOM });
    expect(logAt(inCreekBottom, IN_NORTH_40)).toMatchObject({
      pin: IN_NORTH_40,
      zoneMeshId: CREEK_BOTTOM,
      placeLabel: 'Creek Bottom',
    });
  });
});
