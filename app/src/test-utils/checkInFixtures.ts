import type { MemberCheckIn, Placement } from '@huntclub/core';
import { CheckInMode, Emitter, type DeliveryResult } from '@huntclub/mesh';
import { sentHandle } from '@huntclub/mesh/testing';
import { act } from '@testing-library/react-native';
import { propertyLinePolygon } from '@huntclub/shared';

import type { CheckInRadio, StandOccupancy } from '../checkin/CheckInRadio';
import type { HeardCheckIn } from '../checkin/occupancy';
import type { ClubStand, ClubZone } from '../checkin/placement';
import { nodeDisplayName } from '../map/meshMapData';

/** Where the phone is in the Check In tests. */
export const CHECK_IN_HERE = { lat: 46, lon: -94 };

/** A point in North 40 (where Pond Box stands), north of Creek Bottom. */
export const IN_NORTH_40 = { lat: 46.005, lon: -94 };

/** Three club stands north of CHECK_IN_HERE: Oak Ridge nearest, Creek Stand taken, Pond Box farthest. */
export const CLUB_STANDS: readonly ClubStand[] = [
  { meshId: 2, name: 'Pond Box', type: 'ground_blind', position: IN_NORTH_40 },
  {
    meshId: 3,
    name: 'Creek Stand',
    type: 'ladder',
    position: { lat: 46.002, lon: -94 },
    occupiedBy: 'Dale B.',
  },
  { meshId: 1, name: 'Oak Ridge', type: 'ladder', position: { lat: 46.003, lon: -94 } },
];

/** A box of ground between two latitudes around CHECK_IN_HERE's longitude. */
const band = (south: number, north: number) =>
  propertyLinePolygon([
    [-94.001, south],
    [-93.999, south],
    [-93.999, north],
    [-94.001, north],
  ]);

/**
 * Two drawn zones over CLUB_STANDS: Creek Bottom holds CHECK_IN_HERE, Creek Stand and Oak Ridge;
 * North 40 holds Pond Box.
 */
export const CREEK_BOTTOM = 8;
export const NORTH_40 = 9;
export const CLUB_ZONES: readonly ClubZone[] = [
  { meshId: CREEK_BOTTOM, name: 'Creek Bottom', boundary: band(45.999, 46.004) },
  { meshId: NORTH_40, name: 'North 40', boundary: band(46.004, 46.006) },
];

/** Other hunters' radios in the Check In tests, by node, with the names they show by. */
export const HUNTER_NAMES: ReadonlyMap<number, string> = new Map([
  [0x2000, 'Sam L.'],
  [0x3000, 'Ruth K.'],
]);

/** Sam and Ruth (HUNTER_NAMES), by node. */
export const [SAM, RUTH] = [...HUNTER_NAMES.keys()] as [number, number];
/** Sam, checked in sharing zone only in Creek Bottom (Creek Stand, Oak Ridge and CHECK_IN_HERE). */
export const SAM_ZONE_ONLY = { node: SAM, share: 'zone' as const, zoneId: CREEK_BOTTOM };

/**
 * Who is in the club's stands as heard over the mesh (the board's open check-ins), named from
 * HUNTER_NAMES; `hear` puts in what the board has now and tells the screens, as CheckInBoard does.
 */
export function heardOccupancy(
  checkIns: readonly HeardCheckIn[] = [],
): StandOccupancy & { hear: (now: readonly HeardCheckIn[]) => void } {
  const board = new (class extends Emitter<{ change: MemberCheckIn[] }> {
    all = checkIns as MemberCheckIn[];
    set(next: readonly HeardCheckIn[]) {
      this.all = next as MemberCheckIn[];
      this.emit('change', this.all);
    }
  })();
  return {
    board,
    nameOf: (node) => HUNTER_NAMES.get(node) ?? nodeDisplayName(undefined, node),
    hear: (now) => board.set(now),
  };
}

/**
 * A radio for the Check In screen with nobody checked in: a club member's (stands and a zone)
 * or a free party's. `checkIn` is a mock so tests can see what was sent.
 */
export function checkInRadio(audience: 'club' | 'party'): CheckInRadio {
  return {
    audience,
    graceMinutes: 30,
    checkIns: {
      current: null,
      on: () => () => undefined,
      checkIn: jest.fn(() => ({ result: new Promise(() => undefined) })),
      checkOut: jest.fn(() => ({ result: new Promise(() => undefined) })),
      extend: jest.fn(() => ({ result: new Promise(() => undefined) })),
    },
    ...(audience === 'club'
      ? {
          club: {
            stands: CLUB_STANDS,
            zones: [{ meshId: 9, name: 'North 40' }],
            ...heardOccupancy(),
          },
        }
      : {}),
  } as unknown as CheckInRadio;
}

/** The same radio, already checked in at `placement` (since now). */
export function checkedInRadio(audience: 'club' | 'party', placement: Placement): CheckInRadio {
  const radio = checkInRadio(audience);
  (radio.checkIns as { current: unknown }).current = { placement, checkedInAt: Date.now() };
  return radio;
}

/**
 * A party radio checked in on the move whose check-out ends as `deliver` says (until then it is
 * still going).
 */
export function checkingOutRadio() {
  const radio = checkedInRadio('party', { mode: CheckInMode.Moving });
  let finish: (result: DeliveryResult) => void = () => undefined;
  jest
    .mocked(radio.checkIns.checkOut)
    .mockImplementation(() =>
      sentHandle(new Promise<DeliveryResult>((resolve) => (finish = resolve))),
    );
  return { radio, deliver: (result: DeliveryResult) => act(async () => finish(result)) };
}

/**
 * A club radio whose zones are drawn (CLUB_ZONES) and whose board has heard `checkIns`; `hear`
 * changes what it has heard. Our own node is MY_NODE.
 */
export const MY_NODE = 0x1000;
export function zonedRadio(checkIns: readonly HeardCheckIn[] = []) {
  const radio = checkInRadio('club');
  const heard = heardOccupancy(checkIns);
  radio.club = { ...radio.club!, zones: CLUB_ZONES, ...heard, me: () => MY_NODE };
  return { radio, hear: heard.hear };
}
