import type { MemberCheckIn, Placement } from '@huntclub/core';
import { Emitter } from '@huntclub/mesh';

import type { CheckInRadio, StandOccupancy } from '../checkin/CheckInRadio';
import type { ClubStand } from '../checkin/placement';
import { nodeDisplayName } from '../map/meshMapData';

/** Where the phone is in the Check In tests. */
export const CHECK_IN_HERE = { lat: 46, lon: -94 };

/** Three club stands north of CHECK_IN_HERE: Oak Ridge nearest, Creek Stand taken, Pond Box farthest. */
export const CLUB_STANDS: readonly ClubStand[] = [
  { meshId: 2, name: 'Pond Box', type: 'ground_blind', position: { lat: 46.005, lon: -94 } },
  {
    meshId: 3,
    name: 'Creek Stand',
    type: 'ladder',
    position: { lat: 46.002, lon: -94 },
    occupiedBy: 'Dale B.',
  },
  { meshId: 1, name: 'Oak Ridge', type: 'ladder', position: { lat: 46.003, lon: -94 } },
];

/** Other hunters' radios in the Check In tests, by node, with the names they show by. */
export const HUNTER_NAMES: ReadonlyMap<number, string> = new Map([
  [0x2000, 'Sam L.'],
  [0x3000, 'Ruth K.'],
]);

/**
 * Who is in the club's stands as heard over the mesh (the board's open check-ins), named from
 * HUNTER_NAMES; `hear` puts in what the board has now and tells the screens, as CheckInBoard does.
 */
export function heardOccupancy(
  checkIns: readonly Pick<MemberCheckIn, 'node' | 'standId'>[] = [],
): StandOccupancy & { hear: (now: readonly Pick<MemberCheckIn, 'node' | 'standId'>[]) => void } {
  const board = new (class extends Emitter<{ change: MemberCheckIn[] }> {
    all = checkIns as MemberCheckIn[];
    set(next: readonly Pick<MemberCheckIn, 'node' | 'standId'>[]) {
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
 * A radio for the Check In screen with nobody checked in: a club member's (stands and an area)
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
    },
    ...(audience === 'club'
      ? {
          club: {
            stands: CLUB_STANDS,
            areas: [{ meshId: 9, name: 'North 40' }],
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
