// MeshClient: receipts, positions, node info, who is on the channel, and radio battery.

import { create, toBinary } from '@bufbuild/protobuf';
import { Mesh, Portnums } from '../protobufs';
import { PORT } from '../codec/ports';
import { MeshClient } from '../MeshClient';
import { FakeRadio } from '../transports/FakeTransport';
import { collect, connectedClient as connected, connectedMesh, tick } from '../testing/fixtures';
import {
  AppMessageType,
  CheckInMode,
  HUNTCLUB_PORT,
  encodeAppMessage,
  type AppMessage,
} from '../codec/appPort';

import { fakeTimers } from '../testing/timers';

import { ALICE, BOB, CAROL, pair } from '../testing/meshClientFixtures';

fakeTimers();

describe('two radios over the air', () => {
  it('sends a Receipt back and the sender sees it', async () => {
    const { alice, bob } = await pair();
    const receipts = collect(alice, 'appMessage');
    bob.on('appMessage', ({ message }) => {
      if (message.type !== AppMessageType.Receipt) {
        bob.sendAppMessage(
          { type: AppMessageType.Receipt, id: 77, sender: bob.myNodeNum, ackedId: message.id },
          { wantAck: false },
        );
      }
    });
    alice.sendAppMessage({
      type: AppMessageType.CheckIn,
      id: 555,
      sender: ALICE,
      mode: CheckInMode.Moving,
    });
    await tick(1000);
    expect(receipts.map((r) => r.message)).toEqual([
      { type: AppMessageType.Receipt, id: 77, sender: BOB, ackedId: 555 },
    ]);
  });

  it('does not report our own app message back to us', async () => {
    const { alice } = await pair();
    const own = collect(alice, 'appMessage');
    const msg: AppMessage = { type: AppMessageType.CheckOut, id: 9, sender: ALICE };
    alice.sendAppMessage(msg);
    await tick(300);
    // A relay echoes it back to Alice's radio.
    const radio = (alice as unknown as { transport: FakeRadio }).transport;
    radio.injectData(ALICE, HUNTCLUB_PORT, encodeAppMessage(msg));
    await tick();
    expect(own).toHaveLength(0);
  });
});

describe('two radios over the air', () => {
  it('emits positions and updates the node DB', async () => {
    const { bobRadio, bob } = await pair();
    const positions = collect(bob, 'position');
    bobRadio.injectData(
      ALICE,
      Portnums.PortNum.POSITION_APP,
      toBinary(
        Mesh.PositionSchema,
        create(Mesh.PositionSchema, { latitudeI: 445000000, longitudeI: -932500000, time: 1 }),
      ),
      { hopStart: 3, hopLimit: 2 },
    );
    await tick();
    expect(positions).toEqual([expect.objectContaining({ from: ALICE, lat: 44.5, lon: -93.25 })]);
    expect(bob.nodes.get(ALICE)?.position?.latitudeI).toBe(445000000);
    expect(bob.nodes.get(ALICE)?.hopsAway).toBe(1);
  });
});

describe('two radios over the air: when a position was taken', () => {
  const MINUTE_S = 60;
  /** Bob's radio hears a POSITION_APP from Alice carrying `time` (Unix seconds, 0: none). */
  async function heardPosition(time: number) {
    const { bobRadio, bob } = await pair();
    bobRadio.injectData(
      ALICE,
      Portnums.PortNum.POSITION_APP,
      toBinary(
        Mesh.PositionSchema,
        create(Mesh.PositionSchema, { latitudeI: 445000000, longitudeI: -932500000, time }),
      ),
    );
    await tick();
    return bob.nodes.get(ALICE)!;
  }
  const nowS = () => Math.floor(Date.now() / 1000);

  it('an old fix sent late is dated by its own time, decoded from the packet', async () => {
    const taken = nowS() - 30 * MINUTE_S;
    const node = await heardPosition(taken);
    expect(node.position?.time).toBe(taken);
    expect(node.positionAt).toBe(taken * 1000);
  });

  it('no time, ordinary skew or a clock ahead: dated when this phone heard it', async () => {
    for (const time of [0, nowS() - 20, nowS() + 24 * 60 * MINUTE_S]) {
      const before = Date.now();
      const node = await heardPosition(time);
      expect(node.positionAt).toBeGreaterThanOrEqual(before);
      expect(node.positionAt).toBeLessThanOrEqual(Date.now());
    }
  });
});

describe('two radios over the air', () => {
  it("a forgotten position stays forgotten when the radio's node list comes again (privacy audit)", async () => {
    const { bobRadio, bob } = await pair();
    const at = (time: number) => ({ latitudeI: 445000000, longitudeI: -932500000, time });
    const nodeList = (time: number) =>
      bobRadio.injectFromRadio({
        payloadVariant: { case: 'nodeInfo', value: { num: ALICE, position: at(time) } },
      });
    nodeList(1);
    await tick();
    expect(bob.nodes.get(ALICE)?.position).toBeDefined();

    // Alice now shares zone only; then Bob's radio reconnects and hands over its node list.
    bob.forgetPosition(ALICE);
    expect(bob.nodes.get(ALICE)?.position).toBeUndefined();
    const forgotten = Math.floor(Date.now() / 1000);
    nodeList(forgotten - 60);
    nodeList(0); // undated: could be from before
    await tick();
    expect(bob.nodes.get(ALICE)?.position).toBeUndefined();

    // One dated after it is newer (her Ask for a Hand, Show my exact location): kept.
    nodeList(forgotten + 60);
    await tick();
    expect(bob.nodes.get(ALICE)?.position?.time).toBe(forgotten + 60);

    // A live position is kept as before, and the node list may follow it again.
    bob.forgetPosition(ALICE);
    bobRadio.injectData(
      ALICE,
      Portnums.PortNum.POSITION_APP,
      toBinary(Mesh.PositionSchema, create(Mesh.PositionSchema, at(0))),
    );
    await tick();
    expect(bob.nodes.get(ALICE)?.position).toBeDefined();
    nodeList(0);
    await tick();
    expect(bob.nodes.get(ALICE)?.position).toBeDefined();
  });
});

describe('two radios over the air', () => {
  it('updates node info from NODEINFO_APP packets', async () => {
    const { bobRadio, bob } = await pair();
    const infos = collect(bob, 'nodeinfo');
    bobRadio.injectData(
      CAROL,
      Portnums.PortNum.NODEINFO_APP,
      toBinary(Mesh.UserSchema, create(Mesh.UserSchema, { longName: 'Carol', shortName: 'CR' })),
    );
    await tick();
    expect(bob.nodes.get(CAROL)?.user?.longName).toBe('Carol');
    expect(infos.at(-1)?.node.num).toBe(CAROL);
  });
});

describe('who is on the channel', () => {
  it('emits heard for live packets from others (not our own, not duplicates)', async () => {
    const {
      clients: [alice, bob],
    } = await connectedMesh([{ nodeNum: ALICE }, { nodeNum: BOB }], { air: { duplicates: 2 } });
    const heardByBob = collect(bob, 'heard');
    const heardByAlice = collect(alice, 'heard');
    alice.sendText('hi', { wantAck: false });
    await tick(500);
    expect(heardByBob).toEqual([
      expect.objectContaining({
        from: ALICE,
        channel: 0,
        portnum: Portnums.PortNum.TEXT_MESSAGE_APP,
      }),
    ]);
    expect(heardByAlice).toEqual([]);
  });

  it('sendNodeInfo with wantResponse: every node on the channel answers once', async () => {
    const {
      clients: [alice],
    } = await connectedMesh(
      [
        { nodeNum: ALICE },
        { nodeNum: BOB, longName: 'Bob' },
        { nodeNum: CAROL, longName: 'Carol' },
      ],
      {
        air: { duplicates: 1 },
      },
    );
    const heard = collect(alice, 'heard');
    const h = alice.sendNodeInfo({ wantResponse: true });
    await tick(1000);
    await expect(h.result).resolves.toEqual({ status: 'sent' });
    const replies = heard.filter((e) => e.portnum === PORT.nodeInfo);
    expect(replies.map((e) => e.from).sort()).toEqual([BOB, CAROL].sort());
    expect(alice.nodes.get(BOB)?.user?.longName).toBe('Bob');
  });

  it('sendNodeInfo needs our node info from the handshake', () => {
    const client = new MeshClient({ transport: new FakeRadio({ nodeNum: ALICE }) });
    expect(() => client.sendNodeInfo()).toThrow('handshake');
  });
});

describe('radio battery (device metrics)', () => {
  it("reads our radio's battery from its NodeInfo in the config dump", async () => {
    const { client } = await connected({ nodeNum: ALICE, deviceMetrics: { batteryLevel: 64 } });
    expect(client.nodes.get(ALICE)?.deviceMetrics?.batteryLevel).toBe(64);
    expect(client.nodes.get(ALICE)?.deviceMetricsAt).toBe(Date.now());
  });

  it('replaces the battery with each later TELEMETRY_APP packet from our radio', async () => {
    const { radio, client } = await connected({
      nodeNum: ALICE,
      deviceMetrics: { batteryLevel: 0 },
    });
    const updates = collect(client, 'nodeinfo');
    expect(client.nodes.get(ALICE)?.deviceMetrics?.batteryLevel).toBe(0);

    await tick(60_000);
    radio.injectOwnTelemetry({ batteryLevel: 101, voltage: 4.9 });
    await tick();
    expect(client.nodes.get(ALICE)?.deviceMetrics?.batteryLevel).toBe(101);
    expect(client.nodes.get(ALICE)?.deviceMetricsAt).toBe(Date.now());

    await tick(60_000);
    radio.injectOwnTelemetry({ batteryLevel: 93 });
    await tick();
    expect(client.nodes.get(ALICE)?.deviceMetrics?.batteryLevel).toBe(93);
    expect(updates.map((u) => u.node.num)).toEqual([ALICE, ALICE]);
  });

  it('treats telemetry with from = 0 as our own radio', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    radio.injectTelemetry(0, { batteryLevel: 55 });
    await tick();
    expect(client.nodes.get(ALICE)?.deviceMetrics?.batteryLevel).toBe(55);
    expect(client.nodes.has(0)).toBe(false);
  });

  it("keeps other radios' batteries from their mesh telemetry", async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    radio.injectTelemetry(BOB, { batteryLevel: 40 });
    await tick();
    expect(client.nodes.get(BOB)?.deviceMetrics?.batteryLevel).toBe(40);
    expect(client.nodes.get(ALICE)?.deviceMetrics).toBeUndefined();
  });
});

describe('radio battery (device metrics)', () => {
  it("dates another radio's config-dump metrics by its last-heard time", async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    radio.injectFromRadio({
      payloadVariant: {
        case: 'nodeInfo',
        value: { num: CAROL, lastHeard: 1_764_000_000, deviceMetrics: { batteryLevel: 77 } },
      },
    });
    await tick();
    expect(client.nodes.get(CAROL)?.deviceMetricsAt).toBe(1_764_000_000_000);
  });

  it('ignores telemetry that is not device metrics', async () => {
    const { radio, client } = await connected({
      nodeNum: ALICE,
      deviceMetrics: { batteryLevel: 80 },
    });
    // Telemetry.environment_metrics = 3, temperature = 1 (float 20.0)
    radio.injectData(
      ALICE,
      Portnums.PortNum.TELEMETRY_APP,
      Uint8Array.of(0x1a, 0x05, 0x0d, 0, 0, 0xa0, 0x41),
    );
    await tick();
    expect(client.nodes.get(ALICE)?.deviceMetrics?.batteryLevel).toBe(80);
  });
});
