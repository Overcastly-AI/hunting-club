// Characterization of MeshClient's edges the other suites don't reach: what it ignores from the
// radio, its handshake when the first write fails, and the defaults of its smaller sends.

import { fromBinary } from '@bufbuild/protobuf';
import { Mesh, Portnums } from '../protobufs';
import { eventLog } from '../testing/meshClientFixtures';
import { HUNTCLUB_PORT } from '../codec/appPort';
import { encodeRouting } from '../codec/radio';
import { QUEUE_FULL_RES } from '../transports/FakeTransport';
import {
  NODES,
  collect,
  connectedClient,
  createClient,
  failNextWrites,
  swallowWrites,
  tick,
} from '../testing/fixtures';
import { FakeRadio } from '../transports/FakeTransport';
import { fakeTimers } from '../testing/timers';

fakeTimers();

const { alice: ALICE, bob: BOB } = NODES;
const GARBAGE = new Uint8Array([0xff, 0xff, 0xff]);

describe('MeshClient: what it ignores from live packets', () => {
  it('passes a packet on a port it does not read only to `heard`', async () => {
    const { radio, client } = await connectedClient();
    const heard = collect(client, 'heard');
    const texts = collect(client, 'text');
    radio.injectData(BOB, Portnums.PortNum.RANGE_TEST_APP, new Uint8Array([1]));
    await tick();
    expect(heard.map((h) => h.portnum)).toEqual([Portnums.PortNum.RANGE_TEST_APP]);
    expect(texts).toEqual([]);
  });

  it('drops undecodable telemetry, node info and app messages', async () => {
    const { events, log } = eventLog();
    const { radio, client } = await connectedClient({}, { log });
    const before = client.nodes.get(BOB);
    const nodeinfo = collect(client, 'nodeinfo');
    const appMessages = collect(client, 'appMessage');
    radio.injectData(BOB, Portnums.PortNum.TELEMETRY_APP, GARBAGE);
    radio.injectData(BOB, Portnums.PortNum.NODEINFO_APP, GARBAGE);
    radio.injectData(BOB, HUNTCLUB_PORT, GARBAGE);
    await tick();
    expect(nodeinfo).toEqual([]);
    expect(appMessages).toEqual([]);
    expect(client.nodes.get(BOB)?.user).toEqual(before?.user);
    expect(events).toContain('rx.appMessageInvalid');
  });

  it('ignores Routing packets that answer nothing or carry no error reason', async () => {
    const { radio, client } = await connectedClient();
    swallowWrites(radio);
    const handle = client.sendText('anyone?');
    await tick(1_000);
    const acks = collect(client, 'ack');
    const naks = collect(client, 'nak');
    radio.injectData(BOB, Portnums.PortNum.ROUTING_APP, encodeRouting(Mesh.Routing_Error.NONE));
    radio.injectData(BOB, Portnums.PortNum.ROUTING_APP, GARBAGE, { requestId: handle.id });
    await tick();
    expect(acks).toEqual([]);
    expect(naks).toEqual([]);
  });
});

describe('MeshClient: what it ignores from the config dump and traceroutes', () => {
  it('ignores a config section with no case', async () => {
    const { radio, client } = await connectedClient();
    const sections = Object.keys(client.config);
    radio.injectFromRadio({ payloadVariant: { case: 'config', value: {} } });
    radio.injectFromRadio({ payloadVariant: { case: 'moduleConfig', value: {} } });
    await tick();
    expect(Object.keys(client.config)).toEqual(sections);
  });

  it('dates no metrics from the node list for a node never heard', async () => {
    const { radio, client } = await connectedClient();
    radio.injectFromRadio({
      payloadVariant: {
        case: 'nodeInfo',
        value: { num: BOB, deviceMetrics: { batteryLevel: 40 } },
      },
    });
    await tick();
    expect(client.nodes.get(BOB)?.deviceMetrics?.batteryLevel).toBe(40);
    expect(client.nodes.get(BOB)?.deviceMetricsAt).toBeUndefined();
  });

  it('ignores a traceroute answer when none is awaited', async () => {
    const { radio, client } = await connectedClient();
    const nodeinfo = collect(client, 'nodeinfo');
    radio.injectData(BOB, Portnums.PortNum.TRACEROUTE_APP, new Uint8Array(), { requestId: 7 });
    await tick();
    expect(nodeinfo).toEqual([]);
  });
});

describe('MeshClient: the handshake when its first write fails', () => {
  it('logs it and asks again after handshakeTimeoutMs', async () => {
    const { events, log } = eventLog();
    const radio = new FakeRadio({ nodeNum: ALICE });
    failNextWrites(radio, 1);
    const client = createClient(radio, { log, handshakeTimeoutMs: 10_000 });
    await client.connect();
    await tick();
    expect(events).toContain('handshake.writeFailed');
    expect(client.state).toBe('configuring');
    await tick(10_000);
    expect(client.isReady).toBe(true);
    await expect(client.waitUntilReady()).resolves.toBeUndefined();
  });
});

describe('MeshClient: smaller sends', () => {
  it('sends a position on channel 0 with its altitude rounded', async () => {
    const { radio, client } = await connectedClient();
    const handle = client.sendPosition({ lat: 45.5, lon: -93.25, altitude: 301.6, time: 5_000 });
    await tick(1_000);
    const sent = radio.sentPackets().find((p) => p.id === handle.id)!;
    expect(sent.channel).toBe(0);
    expect(sent.wantAck).toBe(false);
    const data = sent.payloadVariant.value as Mesh.Data;
    expect(fromBinary(Mesh.PositionSchema, data.payload)).toMatchObject({
      latitudeI: 455_000_000,
      longitudeI: -932_500_000,
      altitude: 302,
      time: 5,
      locationSource: Mesh.Position_LocSource.LOC_EXTERNAL,
    });
  });

  it('refuses to send node info before the handshake', () => {
    const client = createClient(new FakeRadio({ nodeNum: ALICE }));
    expect(() => client.sendNodeInfo()).toThrow('Our node info is not known yet');
  });

  it('sends node info to one node when asked', async () => {
    const { radio, client } = await connectedClient();
    const handle = client.sendNodeInfo({ to: BOB });
    await tick(1_000);
    expect(radio.sentPackets().find((p) => p.id === handle.id)).toMatchObject({
      to: BOB,
      channel: 0,
    });
  });

  it('writes no heartbeat while the link is down', async () => {
    const radio = new FakeRadio({ nodeNum: ALICE });
    const client = createClient(radio);
    await client.heartbeat();
    expect(radio.writes).toEqual([]);
  });

  it('reports a traceroute our radio refused as not sent', async () => {
    const { client } = await connectedClient({ queueStatusRes: QUEUE_FULL_RES });
    const result = client.traceroute(BOB);
    await tick(1_000);
    await expect(result).resolves.toEqual({ status: 'notSent' });
  });
});
