import type { CheckInBoard } from '@huntclub/core';
import { CheckInMode, type MeshClient } from '@huntclub/mesh';

import { MINUTE_MS } from '@huntclub/core';

import { CLUB_STANDS, CLUB_ZONES, CREEK_BOTTOM } from '../../test-utils/checkInFixtures';
import { NOW, nodeDb } from '../../test-utils/mapFixtures';
import { DALE, ME } from '../../test-utils/safetyRadioFakes';
import {
  mapNode,
  memberCheckIn,
  meshSnapshot,
  SAM,
  secondsAgo,
} from '../../test-utils/meshMapFixtures';
import { openClubStands } from '../../checkin/occupancy';
import { openStandOnMap, type ClubStand } from '../../checkin/placement';
import { UNNAMED_STAND } from '../labels';
import { buildMapData, type MapNode, type MapRadio, type MeshSnapshot } from '../meshMapData';

// Compile-time check: the real radio objects fit what the map listens to.
type Fits<T, U extends T> = U;
export type RealClientFits = Fits<MapRadio['client'], MeshClient>;
export type RealBoardFits = Fits<MapRadio['board'], CheckInBoard>;

describe('buildMapData', () => {
  it('shows checked-in hunters with their radio position, GPS time and stand name', () => {
    const data = buildMapData(
      meshSnapshot(),
      { stand: (id) => (id === 7 ? 'Creek Stand' : undefined) },
      NOW,
    );
    expect(data.hunters).toEqual([
      {
        id: String(DALE),
        displayName: 'Dale',
        initials: 'DM',
        position: { lat: 40.79, lon: -77.86 },
        heardAt: secondsAgo(90) * 1000,
        place: { kind: 'stand', name: 'Creek Stand' },
        signal: { lastHeard: secondsAgo(90) },
      },
    ]);
  });

  it('copies what the radio measured of a hunter’s signal', () => {
    const db = meshSnapshot().nodes as Map<number, MapNode>;
    db.set(DALE, { ...db.get(DALE)!, snr: -9.5, rssi: -104, hopsAway: 1 });
    const [dale] = buildMapData(meshSnapshot({ nodes: db }), {}, NOW).hunters;
    expect(dale?.signal).toEqual({ lastHeard: secondsAgo(90), snr: -9.5, rssi: -104, hopsAway: 1 });
  });

  it('never shows hunters who are not checked in, or ourselves', () => {
    const data = buildMapData(
      meshSnapshot({ checkIns: [memberCheckIn(ME, CheckInMode.Moving)] }),
      {},
      NOW,
    );
    expect(data.hunters).toEqual([]);
  });
});

describe('buildMapData', () => {
  it('uses the spot pin when the radio has no GPS fix, timed from the check-in', () => {
    const pin = { lat: 40.81, lon: -77.84 };
    const data = buildMapData(
      meshSnapshot({
        nodes: nodeDb([
          { num: SAM, lastHeard: secondsAgo(5), position: { latitudeI: 0, longitudeI: 0 } },
        ]),
        checkIns: [memberCheckIn(SAM, CheckInMode.Spot, { pin })],
      }),
      {},
      NOW,
    );
    expect(data.hunters[0]).toMatchObject({
      position: pin,
      heardAt: NOW - 30 * MINUTE_MS,
      place: { kind: 'spot' },
    });
  });

  it('shows a hunter whose radio has no clock, timed by when this phone heard the position', () => {
    // A radio with no GPS and no clock sends time 0 and its lastHeard is 0 (rx_time 0).
    const data = buildMapData(
      meshSnapshot({
        nodes: nodeDb([
          {
            num: SAM,
            lastHeard: 0,
            positionAt: NOW - 20_000,
            position: { latitudeI: 40.8 * 1e7, longitudeI: -77.85 * 1e7, time: 0 },
          },
        ]),
        checkIns: [memberCheckIn(SAM, CheckInMode.Moving)],
      }),
      {},
      NOW,
    );
    expect(data.hunters[0]).toMatchObject({
      position: { lat: 40.8, lon: -77.85 },
      heardAt: NOW - 20_000,
    });
  });
});

describe('buildMapData', () => {
  it('drops a hunter on the move with no position rather than guessing', () => {
    const data = buildMapData(
      meshSnapshot({
        nodes: nodeDb([{ num: SAM, lastHeard: secondsAgo(5) }]),
        checkIns: [memberCheckIn(SAM, CheckInMode.Moving)],
      }),
      {},
      NOW,
    );
    expect(data.hunters).toEqual([]);
  });

  it('prefers names from this phone and falls back to radio names, then the node id', () => {
    const named = buildMapData(
      meshSnapshot(),
      { member: () => ({ displayName: 'Dale M.', initials: 'DM' }) },
      NOW,
    );
    expect(named.hunters[0]).toMatchObject({
      displayName: 'Dale M.',
      place: { name: UNNAMED_STAND },
    });

    const anonymous = buildMapData(
      meshSnapshot({
        nodes: nodeDb([
          { num: DALE, position: { latitudeI: 1, longitudeI: 1, time: secondsAgo(1) } },
        ]),
      }),
      {},
      NOW,
    );
    expect(anonymous.hunters[0]).toMatchObject({ displayName: '!2000', initials: '!20' });
  });

  it('names the zone for hunters on the move inside one', () => {
    const data = buildMapData(
      meshSnapshot({ checkIns: [memberCheckIn(SAM, CheckInMode.Moving, { zoneId: 3 })] }),
      { zone: () => 'North 40' },
      NOW,
    );
    expect(data.hunters[0]?.place).toEqual({ kind: 'moving', zoneName: 'North 40' });
  });
});

describe('buildMapData', () => {
  it('counts radios heard in the last 10 minutes, not ours', () => {
    const data = buildMapData(
      meshSnapshot({
        nodes: nodeDb([
          mapNode(ME, 'Me', 'ME'),
          mapNode(DALE, 'Dale', 'DM', undefined, undefined, 20),
          mapNode(SAM, 'Sam', 'SK', undefined, undefined, 15 * 60),
        ]),
      }),
      {},
      NOW,
    );
    expect(data.mesh).toEqual({
      radioConnected: true,
      radioCount: 1,
      lastHeardAt: secondsAgo(20) * 1000,
    });
  });
});

// CLUB_STANDS: Oak Ridge (1) and Pond Box (2) free; Creek Stand (3) taken in the club's list.
const [pondBox, , oakRidge] = CLUB_STANDS as [ClubStand, ClubStand, ClubStand];
const openOf = (over: Partial<MeshSnapshot>) =>
  buildMapData(meshSnapshot({ stands: CLUB_STANDS, ...over }), {}, NOW).openStands;

describe('buildMapData open stands', () => {
  it("shows the club's stands nobody is in, by name, as the map draws them", () => {
    expect(openOf({ checkIns: [] })).toEqual([oakRidge, pondBox].map(openStandOnMap));
  });

  it('closes a stand someone is checked in to over the mesh, ours included', () => {
    expect(openOf({ checkIns: [memberCheckIn(DALE, CheckInMode.Stand, { standId: 1 })] })).toEqual([
      openStandOnMap(pondBox),
    ]);
    expect(openOf({ checkIns: [memberCheckIn(ME, CheckInMode.Stand, { standId: 2 })] })).toEqual([
      openStandOnMap(oakRidge),
    ]);
  });

  it('leaves every free stand open for a hunter on the move, at a spot or in a zone', () => {
    const data = buildMapData(
      meshSnapshot({
        stands: CLUB_STANDS,
        checkIns: [
          memberCheckIn(SAM, CheckInMode.Moving),
          memberCheckIn(DALE, CheckInMode.Spot, { pin: { lat: 40.81, lon: -77.84 } }),
          memberCheckIn(ME, CheckInMode.Zone, { zoneId: 9 }),
        ],
      }),
      {},
      NOW,
    );
    expect(data.openStands.map((s) => s.name)).toEqual(['Oak Ridge', 'Pond Box']);
    expect(data.hunters.map((h) => h.displayName)).toEqual(['Sam', 'Dale']);
  });

  it('shows no open stands with no club saved here (a free party, offline), and still the hunters', () => {
    const data = buildMapData(meshSnapshot({ stands: undefined }), {}, NOW);
    expect(data.openStands).toEqual([]);
    expect(data.hunters.map((h) => h.displayName)).toEqual(['Dale']);
    expect(buildMapData(meshSnapshot({ stands: [] }), {}, NOW).openStands).toEqual([]);
  });
});

describe('buildMapData open stands', () => {
  it('under Zone only, closes every stand in an occupied zone, but never for our own', () => {
    const inCreek = (n: number, share: 'zone' | 'exact') =>
      memberCheckIn(n, CheckInMode.Spot, { share, zoneId: CREEK_BOTTOM });
    // Creek Bottom holds Oak Ridge (and Creek Stand, taken in the club's list); Pond Box is not in it.
    expect(openOf({ zones: CLUB_ZONES, checkIns: [inCreek(DALE, 'zone')] })).toEqual([
      openStandOnMap(pondBox),
    ]);
    // Exact: unchanged. Our own zone-only check-in: our zone stays open to us.
    expect(openOf({ zones: CLUB_ZONES, checkIns: [inCreek(DALE, 'exact')] })).toEqual(
      openOf({ checkIns: [] }),
    );
    expect(openOf({ zones: CLUB_ZONES, checkIns: [inCreek(ME, 'zone')] })).toEqual(
      openOf({ checkIns: [] }),
    );
  });

  it("lists the same open stands as the clubhouse board's list", () => {
    const checkIns = [memberCheckIn(DALE, CheckInMode.Stand, { standId: 1 })];
    expect(openOf({ checkIns })).toEqual(openClubStands(CLUB_STANDS, checkIns).map(openStandOnMap));
  });
});
