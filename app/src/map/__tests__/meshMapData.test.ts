import type { CheckInBoard, MemberCheckIn } from '@huntclub/core';
import {
  AppMessageType,
  CheckInMode,
  Emitter,
  type ClientState,
  type MeshClient,
  type MeshClientEvents,
} from '@huntclub/mesh';

import { MINUTE_MS } from '@huntclub/core';

import { CLUB_STANDS, CLUB_ZONES, CREEK_BOTTOM } from '../../test-utils/checkInFixtures';
import { fakeAway } from '../../test-utils/fakeAway';
import { NOW, nodeDb } from '../../test-utils/mapFixtures';
import { NEAR, connectedSafetyRadio } from '../../test-utils/safetyRadioFakes';
import { createMapDataStore, type MapDataStore } from '../dataSource';
import { MAP_UPDATE_INTERVAL_MS } from '../pace';
import { openClubStands } from '../../checkin/occupancy';
import { openStandOnMap, type ClubStand } from '../../checkin/placement';
import { UNNAMED_STAND } from '../labels';
import {
  buildMapData,
  connectMapData,
  type MapNode,
  type MapRadio,
  type MeshSnapshot,
} from '../meshMapData';

// Compile-time check: the real radio objects fit what the map listens to.
type Fits<T, U extends T> = U;
export type RealClientFits = Fits<MapRadio['client'], MeshClient>;
export type RealBoardFits = Fits<MapRadio['board'], CheckInBoard>;

/** Every change drawn at once: these tests are about what is drawn, not when (pacing below). */
const UNPACED = { intervalMs: 0 };

const ME = 0x1000;
const DALE = 0x2000;
const SAM = 0x3000;
const secondsAgo = (s: number) => Math.floor((NOW - s * 1000) / 1000);

const node = (
  num: number,
  name: string,
  short: string,
  lat?: number,
  lon?: number,
  ageS = 30,
): MapNode => ({
  num,
  lastHeard: secondsAgo(ageS),
  user: { longName: name, shortName: short },
  position:
    lat === undefined
      ? undefined
      : { latitudeI: lat * 1e7, longitudeI: lon! * 1e7, time: secondsAgo(ageS) },
});

const checkIn = (
  n: number,
  mode: CheckInMode,
  extra: Partial<MemberCheckIn> = {},
): MemberCheckIn => ({
  node: n,
  mode,
  checkInId: n,
  since: NOW - 30 * MINUTE_MS,
  ...extra,
});

const snapshot = (over: Partial<MeshSnapshot> = {}): MeshSnapshot => ({
  myNodeNum: ME,
  radioConnected: true,
  nodes: nodeDb([
    node(ME, 'Me', 'ME', 40.7, -77.8),
    node(DALE, 'Dale', 'DM', 40.79, -77.86, 90),
    node(SAM, 'Sam', 'SK', 40.8, -77.85),
  ]),
  checkIns: [checkIn(DALE, CheckInMode.Stand, { standId: 7 })],
  ...over,
});

describe('buildMapData', () => {
  it('shows checked-in hunters with their radio position, GPS time and stand name', () => {
    const data = buildMapData(
      snapshot(),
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
    const db = snapshot().nodes as Map<number, MapNode>;
    db.set(DALE, { ...db.get(DALE)!, snr: -9.5, rssi: -104, hopsAway: 1 });
    const [dale] = buildMapData(snapshot({ nodes: db }), {}, NOW).hunters;
    expect(dale?.signal).toEqual({ lastHeard: secondsAgo(90), snr: -9.5, rssi: -104, hopsAway: 1 });
  });

  it('never shows hunters who are not checked in, or ourselves', () => {
    const data = buildMapData(snapshot({ checkIns: [checkIn(ME, CheckInMode.Moving)] }), {}, NOW);
    expect(data.hunters).toEqual([]);
  });
});

describe('buildMapData', () => {
  it('uses the spot pin when the radio has no GPS fix, timed from the check-in', () => {
    const pin = { lat: 40.81, lon: -77.84 };
    const data = buildMapData(
      snapshot({
        nodes: nodeDb([
          { num: SAM, lastHeard: secondsAgo(5), position: { latitudeI: 0, longitudeI: 0 } },
        ]),
        checkIns: [checkIn(SAM, CheckInMode.Spot, { pin })],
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
      snapshot({
        nodes: nodeDb([
          {
            num: SAM,
            lastHeard: 0,
            positionAt: NOW - 20_000,
            position: { latitudeI: 40.8 * 1e7, longitudeI: -77.85 * 1e7, time: 0 },
          },
        ]),
        checkIns: [checkIn(SAM, CheckInMode.Moving)],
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
      snapshot({
        nodes: nodeDb([{ num: SAM, lastHeard: secondsAgo(5) }]),
        checkIns: [checkIn(SAM, CheckInMode.Moving)],
      }),
      {},
      NOW,
    );
    expect(data.hunters).toEqual([]);
  });

  it('prefers names from this phone and falls back to radio names, then the node id', () => {
    const named = buildMapData(
      snapshot(),
      { member: () => ({ displayName: 'Dale M.', initials: 'DM' }) },
      NOW,
    );
    expect(named.hunters[0]).toMatchObject({
      displayName: 'Dale M.',
      place: { name: UNNAMED_STAND },
    });

    const anonymous = buildMapData(
      snapshot({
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
      snapshot({ checkIns: [checkIn(SAM, CheckInMode.Moving, { zoneId: 3 })] }),
      { zone: () => 'North 40' },
      NOW,
    );
    expect(data.hunters[0]?.place).toEqual({ kind: 'moving', zoneName: 'North 40' });
  });
});

describe('buildMapData', () => {
  it('counts radios heard in the last 10 minutes, not ours', () => {
    const data = buildMapData(
      snapshot({
        nodes: nodeDb([
          node(ME, 'Me', 'ME'),
          node(DALE, 'Dale', 'DM', undefined, undefined, 20),
          node(SAM, 'Sam', 'SK', undefined, undefined, 15 * 60),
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
  buildMapData(snapshot({ stands: CLUB_STANDS, ...over }), {}, NOW).openStands;

describe('buildMapData open stands', () => {
  it("shows the club's stands nobody is in, by name, as the map draws them", () => {
    expect(openOf({ checkIns: [] })).toEqual([oakRidge, pondBox].map(openStandOnMap));
  });

  it('closes a stand someone is checked in to over the mesh, ours included', () => {
    expect(openOf({ checkIns: [checkIn(DALE, CheckInMode.Stand, { standId: 1 })] })).toEqual([
      openStandOnMap(pondBox),
    ]);
    expect(openOf({ checkIns: [checkIn(ME, CheckInMode.Stand, { standId: 2 })] })).toEqual([
      openStandOnMap(oakRidge),
    ]);
  });

  it('leaves every free stand open for a hunter on the move, at a spot or in a zone', () => {
    const data = buildMapData(
      snapshot({
        stands: CLUB_STANDS,
        checkIns: [
          checkIn(SAM, CheckInMode.Moving),
          checkIn(DALE, CheckInMode.Spot, { pin: { lat: 40.81, lon: -77.84 } }),
          checkIn(ME, CheckInMode.Zone, { zoneId: 9 }),
        ],
      }),
      {},
      NOW,
    );
    expect(data.openStands.map((s) => s.name)).toEqual(['Oak Ridge', 'Pond Box']);
    expect(data.hunters.map((h) => h.displayName)).toEqual(['Sam', 'Dale']);
  });

  it('shows no open stands with no club saved here (a free party, offline), and still the hunters', () => {
    const data = buildMapData(snapshot({ stands: undefined }), {}, NOW);
    expect(data.openStands).toEqual([]);
    expect(data.hunters.map((h) => h.displayName)).toEqual(['Dale']);
    expect(buildMapData(snapshot({ stands: [] }), {}, NOW).openStands).toEqual([]);
  });
});

describe('buildMapData open stands', () => {
  it('under Zone only, closes every stand in an occupied zone, but never for our own', () => {
    const inCreek = (n: number, share: 'zone' | 'exact') =>
      checkIn(n, CheckInMode.Spot, { share, zoneId: CREEK_BOTTOM });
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
    const checkIns = [checkIn(DALE, CheckInMode.Stand, { standId: 1 })];
    expect(openOf({ checkIns })).toEqual(openClubStands(CLUB_STANDS, checkIns).map(openStandOnMap));
  });
});

class FakeClient extends Emitter<MeshClientEvents> {
  nodes = new Map<number, MapNode>();
  myNodeNum = ME;
  state: ClientState = 'ready';
  fire<K extends keyof MeshClientEvents>(event: K, payload: MeshClientEvents[K]) {
    this.emit(event, payload);
  }
}

class FakeBoard extends Emitter<{ change: MemberCheckIn[] }> {
  all: MemberCheckIn[] = [];
  readonly checkOuts = new Map<number, number>();
  checkedOutAt = (n: number) => this.checkOuts.get(n);
  set(all: MemberCheckIn[]) {
    this.all = all;
    this.emit('change', all);
  }
}

describe('connectMapData', () => {
  it('updates the map store when check-ins and positions change, and stops cleanly', () => {
    const client = new FakeClient();
    const board = new FakeBoard();
    const store = createMapDataStore();
    const stop = connectMapData({ client, board }, store, {}, () => NOW, UNPACED);
    expect(store.getSnapshot().hunters).toEqual([]);
    expect(store.getSnapshot().mesh.radioConnected).toBe(true);

    client.nodes.set(DALE, node(DALE, 'Dale', 'DM', 40.79, -77.86));
    board.set([checkIn(DALE, CheckInMode.Moving)]);
    expect(store.getSnapshot().hunters.map((h) => h.displayName)).toEqual(['Dale']);

    board.set([]);
    expect(store.getSnapshot().hunters).toEqual([]);

    stop();
    board.set([checkIn(DALE, CheckInMode.Moving)]);
    expect(store.getSnapshot().hunters).toEqual([]);
  });

  it('never shows a hunter at a position heard before their last check-out', () => {
    const client = new FakeClient();
    const board = new FakeBoard();
    const store = createMapDataStore();
    connectMapData({ client, board }, store, {}, () => NOW, UNPACED);
    // Dale's radio sent a position on the last outing, then he checked out.
    client.nodes.set(DALE, { ...node(DALE, 'Dale', 'DM', 40.79, -77.86), positionAt: NOW - 1 });
    board.checkOuts.set(DALE, NOW);
    board.set([]);
    expect(store.getSnapshot().hunters).toEqual([]);

    // On the move again with no position yet: not drawn at the old one.
    board.set([checkIn(DALE, CheckInMode.Moving)]);
    expect(store.getSnapshot().hunters).toEqual([]);
    // At a spot: drawn at the spot's pin, not the old position.
    const spot = { lat: 40.7, lon: -77.7 };
    board.set([checkIn(DALE, CheckInMode.Spot, { pin: spot })]);
    expect(store.getSnapshot().hunters.map((h) => h.position)).toEqual([spot]);
    // A position heard since: that is where he is.
    client.nodes.set(DALE, { ...node(DALE, 'Dale', 'DM', 40.8, -77.85), positionAt: NOW + 1 });
    client.fire('position', undefined as never);
    expect(store.getSnapshot().hunters.map((h) => h.position)).toEqual([
      { lat: 40.8, lon: -77.85 },
    ]);
  });
});

describe('connectMapData', () => {
  it('never shows a hunter at a position heard before this check-in (a missed check-out)', () => {
    const client = new FakeClient();
    const board = new FakeBoard();
    const store = createMapDataStore();
    connectMapData({ client, board }, store, {}, () => NOW, UNPACED);
    // Yesterday's position; his check-out then never reached us.
    const yesterday = NOW - 24 * 60 * MINUTE_MS;
    client.nodes.set(DALE, { ...node(DALE, 'Dale', 'DM', 40.79, -77.86), positionAt: yesterday });
    board.set([checkIn(DALE, CheckInMode.Moving)]);
    expect(store.getSnapshot().hunters).toEqual([]);
    const spot = { lat: 40.7, lon: -77.7 };
    board.set([checkIn(DALE, CheckInMode.Spot, { pin: spot })]);
    expect(store.getSnapshot().hunters.map((h) => h.position)).toEqual([spot]);
    // Heard at the moment he checked in: from this outing.
    const since = NOW - 30 * MINUTE_MS;
    client.nodes.set(DALE, { ...node(DALE, 'Dale', 'DM', 40.8, -77.85), positionAt: since });
    client.fire('position', undefined as never);
    expect(store.getSnapshot().hunters.map((h) => h.position)).toEqual([
      { lat: 40.8, lon: -77.85 },
    ]);
  });

  it("keeps the club's open stands in step with check-ins, and none without club stands", () => {
    const client = new FakeClient();
    const board = new FakeBoard();
    const store = createMapDataStore();
    connectMapData({ client, board, stands: CLUB_STANDS }, store, {}, () => NOW, UNPACED);
    expect(store.getSnapshot().openStands.map((s) => s.name)).toEqual(['Oak Ridge', 'Pond Box']);
    board.set([checkIn(DALE, CheckInMode.Stand, { standId: 2 })]);
    expect(store.getSnapshot().openStands.map((s) => s.name)).toEqual(['Oak Ridge']);

    const free = createMapDataStore();
    connectMapData({ client, board }, free, {}, () => NOW, UNPACED);
    expect(free.getSnapshot().openStands).toEqual([]);
  });
});

describe('connectMapData', () => {
  it('counts radios heard and shows hunters from the same radio node DB', () => {
    const client = new FakeClient();
    const board = new FakeBoard();
    const store = createMapDataStore();
    client.nodes.set(ME, node(ME, 'Me', 'ME'));
    client.nodes.set(DALE, node(DALE, 'Dale', 'DM', 40.79, -77.86, 20));
    client.nodes.set(SAM, node(SAM, 'Sam', 'SK', 40.8, -77.85, 60));
    board.all = [checkIn(DALE, CheckInMode.Moving)];
    connectMapData({ client, board }, store, {}, () => NOW, UNPACED);
    const data = store.getSnapshot();
    expect(data.hunters.map((h) => h.displayName)).toEqual(['Dale']);
    expect(data.mesh).toEqual({
      radioConnected: true,
      radioCount: 2,
      lastHeardAt: secondsAgo(20) * 1000,
    });
  });
});

/** How many times the store told the map to redraw. */
function countDraws(store: MapDataStore) {
  const draws = { count: 0 };
  store.subscribe(() => draws.count++);
  return draws;
}

/** The hooks every 'connectMapData pacing (the map only)' group runs. */
function pacingHooks() {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
}

describe('connectMapData pacing (the map only)', () => {
  pacingHooks();

  it('draws the first change at once and the rest of that second as one, at its end', () => {
    const client = new FakeClient();
    const board = new FakeBoard();
    const store = createMapDataStore();
    connectMapData({ client, board }, store, {}, () => NOW);
    const draws = countDraws(store);
    client.nodes.set(DALE, node(DALE, 'Dale', 'DM', 40.79, -77.86));
    board.set([checkIn(DALE, CheckInMode.Moving)]);
    expect(draws.count).toBe(1);

    // He moves, checks out and is gone: one draw, at the end of the second, with him gone.
    client.nodes.set(DALE, node(DALE, 'Dale', 'DM', 40.8, -77.85));
    client.fire('position', undefined as never);
    board.set([]);
    expect(draws.count).toBe(1);
    expect(store.getSnapshot().hunters).toHaveLength(1);
    jest.advanceTimersByTime(MAP_UPDATE_INTERVAL_MS);
    expect(draws.count).toBe(2);
    expect(store.getSnapshot().hunters).toEqual([]);
  });

  it('does not redraw for a packet that changed nothing the map shows', () => {
    const client = new FakeClient();
    const board = new FakeBoard();
    const store = createMapDataStore();
    connectMapData({ client, board }, store, {}, () => NOW, UNPACED);
    const draws = countDraws(store);
    client.fire('text', undefined as never);
    client.fire('nodeinfo', undefined as never);
    expect(draws.count).toBe(0);
  });
});

describe('connectMapData pacing (the map only)', () => {
  pacingHooks();

  it('pauses while the app is away and catches up when it is back; an Ask for a Hand is handled at once all the same', () => {
    const away = fakeAway(true);
    const { client, helpInbox, store: alerts, stop } = connectedSafetyRadio();
    client.nodes.set(DALE, node(DALE, 'Dale', 'DM', 40.79, -77.86));
    const board = new FakeBoard();
    board.all = [checkIn(DALE, CheckInMode.Moving)];
    const map = createMapDataStore();
    const mapClient = Object.assign(client, { state: 'ready' as const });
    connectMapData({ client: mapClient, board, helpInbox }, map, {}, () => NOW, { away });
    const draws = countDraws(map);

    // Phone locked: Dale's radio moves (his check-in heard again) and he asks for a hand.
    client.nodes.set(DALE, node(DALE, 'Dale', 'DM', 40.8, -77.85));
    board.set([checkIn(DALE, CheckInMode.Moving)]);
    client.hear({ type: AppMessageType.HelpRequest, id: 5, sender: DALE, time: 0, pin: NEAR });
    // Safety is never paced: the alert is up while the phone is locked.
    expect(alerts.getSnapshot()).toEqual([
      expect.objectContaining({ kind: 'help', node: DALE, seen: false }),
    ]);
    jest.advanceTimersByTime(10 * MAP_UPDATE_INTERVAL_MS);
    expect(draws.count).toBe(0);

    // Back on screen: the map catches up at once.
    away.set(false);
    expect(draws.count).toBe(1);
    expect(map.getSnapshot().hunters.map((h) => h.position)).toEqual([{ lat: 40.8, lon: -77.85 }]);
    stop();
  });
});

const names = {
  zone: (id: number) => (id === 3 ? 'Zone 3' : undefined),
  property: (id: number) => (id === 1 ? 'North Farm' : undefined),
  propertyCount: 2,
};
const zoneOnly = (extra: Partial<MemberCheckIn> = {}) =>
  checkIn(DALE, CheckInMode.Moving, { share: 'zone', zoneHeardAt: NOW - MINUTE_MS, ...extra });

describe('zone only (Location privacy)', () => {
  it('never draws a dot for a hunter sharing zone only: they are listed by zone instead', () => {
    const data = buildMapData(
      snapshot({ checkIns: [zoneOnly({ propertyId: 1, zoneId: 3 })] }),
      names,
      NOW,
    );
    expect(data.hunters).toEqual([]);
    expect(data.zoneOnly).toEqual([
      {
        id: String(DALE),
        displayName: 'Dale',
        initials: 'DM',
        zoneId: 3,
        propertyId: 1,
        where: 'Zone 3',
        heardAt: NOW - MINUTE_MS,
        signal: { lastHeard: secondsAgo(90) },
      },
    ]);
  });

  it('in no zone: on the property (named with several), else off the property', () => {
    const on = buildMapData(snapshot({ checkIns: [zoneOnly({ propertyId: 1 })] }), names, NOW);
    expect(on.zoneOnly?.[0]?.where).toBe('On North Farm');
    const one = buildMapData(
      snapshot({ checkIns: [zoneOnly({ propertyId: 1 })] }),
      { ...names, propertyCount: 1 },
      NOW,
    );
    expect(one.zoneOnly?.[0]?.where).toBe('On the property');
    const off = buildMapData(snapshot({ checkIns: [zoneOnly()] }), names, NOW);
    expect(off.zoneOnly?.[0]?.where).toBe('Off the property');
  });

  it('their Ask for a Hand open: their exact position is drawn until it ends', () => {
    const data = buildMapData(
      snapshot({ checkIns: [zoneOnly({ zoneId: 3 })], helpOpen: (n) => n === DALE }),
      names,
      NOW,
    );
    expect(data.hunters.map((h) => h.position)).toEqual([{ lat: 40.79, lon: -77.86 }]);
    expect(data.zoneOnly).toBeUndefined();
  });
});

describe('zone only (Location privacy)', () => {
  it('back to exact: a position heard while they shared zone only is not drawn', () => {
    const backAt = NOW - 10_000; // Dale's position was heard 90 s ago, before it
    const data = buildMapData(
      snapshot({ checkIns: [checkIn(DALE, CheckInMode.Moving, { positionsFrom: backAt })] }),
      names,
      NOW,
    );
    expect(data.hunters).toEqual([]);
  });
});
