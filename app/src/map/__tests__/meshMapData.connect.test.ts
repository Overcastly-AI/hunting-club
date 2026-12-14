// connectMapData: the map follows the radio, and paces its redraws.
import type { MemberCheckIn } from '@huntclub/core';
import {
  AppMessageType,
  CheckInMode,
  Emitter,
  type ClientState,
  type MeshClientEvents,
} from '@huntclub/mesh';

import { MINUTE_MS } from '@huntclub/core';

import { CLUB_STANDS } from '../../test-utils/checkInFixtures';
import { fakeAway } from '../../test-utils/fakeAway';
import { NOW } from '../../test-utils/mapFixtures';
import { DALE, ME, NEAR, connectedSafetyRadio } from '../../test-utils/safetyRadioFakes';
import { mapNode, memberCheckIn, SAM, secondsAgo, UNPACED } from '../../test-utils/meshMapFixtures';
import { createMapDataStore, type MapDataStore } from '../dataSource';
import { MAP_UPDATE_INTERVAL_MS } from '../pace';
import { connectMapData, type MapNode } from '../meshMapData';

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

    client.nodes.set(DALE, mapNode(DALE, 'Dale', 'DM', 40.79, -77.86));
    board.set([memberCheckIn(DALE, CheckInMode.Moving)]);
    expect(store.getSnapshot().hunters.map((h) => h.displayName)).toEqual(['Dale']);

    board.set([]);
    expect(store.getSnapshot().hunters).toEqual([]);

    stop();
    board.set([memberCheckIn(DALE, CheckInMode.Moving)]);
    expect(store.getSnapshot().hunters).toEqual([]);
  });

  it('never shows a hunter at a position heard before their last check-out', () => {
    const client = new FakeClient();
    const board = new FakeBoard();
    const store = createMapDataStore();
    connectMapData({ client, board }, store, {}, () => NOW, UNPACED);
    // Dale's radio sent a position on the last outing, then he checked out.
    client.nodes.set(DALE, { ...mapNode(DALE, 'Dale', 'DM', 40.79, -77.86), positionAt: NOW - 1 });
    board.checkOuts.set(DALE, NOW);
    board.set([]);
    expect(store.getSnapshot().hunters).toEqual([]);

    // On the move again with no position yet: not drawn at the old one.
    board.set([memberCheckIn(DALE, CheckInMode.Moving)]);
    expect(store.getSnapshot().hunters).toEqual([]);
    // At a spot: drawn at the spot's pin, not the old position.
    const spot = { lat: 40.7, lon: -77.7 };
    board.set([memberCheckIn(DALE, CheckInMode.Spot, { pin: spot })]);
    expect(store.getSnapshot().hunters.map((h) => h.position)).toEqual([spot]);
    // A position heard since: that is where he is.
    client.nodes.set(DALE, { ...mapNode(DALE, 'Dale', 'DM', 40.8, -77.85), positionAt: NOW + 1 });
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
    client.nodes.set(DALE, {
      ...mapNode(DALE, 'Dale', 'DM', 40.79, -77.86),
      positionAt: yesterday,
    });
    board.set([memberCheckIn(DALE, CheckInMode.Moving)]);
    expect(store.getSnapshot().hunters).toEqual([]);
    const spot = { lat: 40.7, lon: -77.7 };
    board.set([memberCheckIn(DALE, CheckInMode.Spot, { pin: spot })]);
    expect(store.getSnapshot().hunters.map((h) => h.position)).toEqual([spot]);
    // Heard at the moment he checked in: from this outing.
    const since = NOW - 30 * MINUTE_MS;
    client.nodes.set(DALE, { ...mapNode(DALE, 'Dale', 'DM', 40.8, -77.85), positionAt: since });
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
    board.set([memberCheckIn(DALE, CheckInMode.Stand, { standId: 2 })]);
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
    client.nodes.set(ME, mapNode(ME, 'Me', 'ME'));
    client.nodes.set(DALE, mapNode(DALE, 'Dale', 'DM', 40.79, -77.86, 20));
    client.nodes.set(SAM, mapNode(SAM, 'Sam', 'SK', 40.8, -77.85, 60));
    board.all = [memberCheckIn(DALE, CheckInMode.Moving)];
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
    client.nodes.set(DALE, mapNode(DALE, 'Dale', 'DM', 40.79, -77.86));
    board.set([memberCheckIn(DALE, CheckInMode.Moving)]);
    expect(draws.count).toBe(1);

    // He moves, checks out and is gone: one draw, at the end of the second, with him gone.
    client.nodes.set(DALE, mapNode(DALE, 'Dale', 'DM', 40.8, -77.85));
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
    client.nodes.set(DALE, mapNode(DALE, 'Dale', 'DM', 40.79, -77.86));
    const board = new FakeBoard();
    board.all = [memberCheckIn(DALE, CheckInMode.Moving)];
    const map = createMapDataStore();
    const mapClient = Object.assign(client, { state: 'ready' as const });
    connectMapData({ client: mapClient, board, helpInbox }, map, {}, () => NOW, { away });
    const draws = countDraws(map);

    // Phone locked: Dale's radio moves (his check-in heard again) and he asks for a hand.
    client.nodes.set(DALE, mapNode(DALE, 'Dale', 'DM', 40.8, -77.85));
    board.set([memberCheckIn(DALE, CheckInMode.Moving)]);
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
