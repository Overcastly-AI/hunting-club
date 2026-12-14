import { fromBinary } from '@bufbuild/protobuf';
import { Mesh, Portnums } from '../protobufs';
import {
  TRACEROUTE_INTERVAL_MS,
  TRACEROUTE_TIMEOUT_MS,
  type TracerouteResult,
} from '../MeshClient';
import { encodeRouteReport, type RouteReport } from '../codec/traceroute';
import { STOCK_DEFAULT_CHANNEL, TEST_PSK } from '../transports/FakeTransport';
import { NODES, connectedClient, tick } from '../testing/fixtures';

const { alice: ALICE, bob: BOB, carol: CAROL } = NODES;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('signal on the node record', () => {
  it('keeps the SNR, RSSI, hops and channel of the last packet heard', async () => {
    const { radio, client } = await connectedClient({ nodeNum: ALICE });
    radio.injectText(BOB, 'hi', {
      channel: 1,
      rxSnr: -6.25,
      rxRssi: -98,
      hopStart: 3,
      hopLimit: 1,
    });
    await tick();
    expect(client.nodes.get(BOB)).toMatchObject({ snr: -6.25, rssi: -98, hopsAway: 2, channel: 1 });
  });

  it('keeps an SNR of 0 when the packet came over the air', async () => {
    const { radio, client } = await connectedClient({ nodeNum: ALICE });
    radio.injectText(BOB, 'a', { rxSnr: 5, rxRssi: -70 });
    radio.injectText(BOB, 'b', { rxSnr: 0, rxRssi: -110 });
    await tick();
    expect(client.nodes.get(BOB)).toMatchObject({ snr: 0, rssi: -110 });
  });

  it('drops an older RSSI when the node DB brings a newer SNR alone', async () => {
    const { radio, client } = await connectedClient({ nodeNum: ALICE });
    radio.injectText(BOB, 'a', { rxSnr: 5, rxRssi: -70 });
    await tick();
    radio.injectFromRadio({
      payloadVariant: { case: 'nodeInfo', value: { num: BOB, snr: -12, hopsAway: 1 } },
    });
    await tick();
    const bob = client.nodes.get(BOB);
    expect(bob).toMatchObject({ snr: -12, hopsAway: 1 });
    expect(bob?.rssi).toBeUndefined();
  });
});

describe('signal on the node record', () => {
  it('does not take a public-key direct message’s channel 0 as the node’s channel', async () => {
    const { radio, client } = await connectedClient({ nodeNum: ALICE });
    radio.injectText(BOB, 'party', { channel: 1 });
    radio.injectPacket({
      from: BOB,
      to: ALICE,
      id: 4242,
      channel: 0,
      pkiEncrypted: true,
      payloadVariant: {
        case: 'decoded',
        value: { portnum: Portnums.PortNum.TEXT_MESSAGE_APP, payload: Uint8Array.of(0x68) },
      },
    });
    await tick();
    expect(client.nodes.get(BOB)?.channel).toBe(1);
  });
});

const REPORT: RouteReport = {
  towards: { relays: [CAROL], snr: [7, -4] },
  back: { relays: [CAROL], snr: [-2, 6.5] },
};

async function start() {
  // A party on the secondary channel, as in a club.
  const { radio, client } = await connectedClient({
    nodeNum: ALICE,
    channels: [STOCK_DEFAULT_CHANNEL, { ...STOCK_DEFAULT_CHANNEL, name: 'Party', psk: TEST_PSK }],
  });
  radio.injectText(BOB, 'hi', { channel: 1 });
  await tick();
  return { radio, client };
}

const lastTraceroute = (radio: Awaited<ReturnType<typeof start>>['radio']) => {
  const p = radio
    .sentPackets()
    .filter(
      (s) =>
        s.payloadVariant.case === 'decoded' &&
        s.payloadVariant.value.portnum === Portnums.PortNum.TRACEROUTE_APP,
    )
    .at(-1);
  return p ? { packet: p, data: p.payloadVariant.value as Mesh.Data } : undefined;
};

describe('traceroute (Check signal)', () => {
  it('sends a stock traceroute to the node on its channel, and reads the answer', async () => {
    const { radio, client } = await start();
    const result = client.traceroute(BOB);
    await tick(500);
    const sent = lastTraceroute(radio)!;
    expect(sent.packet).toMatchObject({ to: BOB, channel: 1, wantAck: false, hopLimit: 3 });
    expect(sent.data.wantResponse).toBe(true);
    expect(fromBinary(Mesh.RouteDiscoverySchema, sent.data.payload).route).toEqual([]);

    // Another node's answer, or one to another request, is not ours.
    radio.injectData(CAROL, Portnums.PortNum.TRACEROUTE_APP, encodeRouteReport(REPORT), {
      requestId: sent.packet.id,
    });
    radio.injectData(BOB, Portnums.PortNum.TRACEROUTE_APP, encodeRouteReport(REPORT), {
      requestId: sent.packet.id + 1,
    });
    radio.injectData(BOB, Portnums.PortNum.TRACEROUTE_APP, encodeRouteReport(REPORT), {
      to: ALICE,
      requestId: sent.packet.id,
    });
    await expect(result).resolves.toEqual({ status: 'answered', report: REPORT });
  });

  it('sends at most one every TRACEROUTE_INTERVAL_MS, and one at a time', async () => {
    const { radio, client } = await start();
    const first = client.traceroute(BOB);
    await tick(1000);
    const sent = lastTraceroute(radio)!;
    await expect(client.traceroute(CAROL)).resolves.toEqual({
      status: 'tooSoon',
      retryInMs: TRACEROUTE_TIMEOUT_MS - 1000,
    });
    radio.injectData(BOB, Portnums.PortNum.TRACEROUTE_APP, encodeRouteReport(REPORT), {
      requestId: sent.packet.id,
    });
    await first;
    await expect(client.traceroute(BOB)).resolves.toEqual({
      status: 'tooSoon',
      retryInMs: TRACEROUTE_INTERVAL_MS - 1000,
    });
    await tick(TRACEROUTE_INTERVAL_MS - 1000);
    void client.traceroute(BOB);
    await tick(500);
    expect(lastTraceroute(radio)!.packet.id).not.toBe(sent.packet.id);
  });
});

describe('traceroute (Check signal)', () => {
  it('gives up with no answer after TRACEROUTE_TIMEOUT_MS', async () => {
    const { client } = await start();
    const results: TracerouteResult[] = [];
    void client.traceroute(BOB).then((r) => results.push(r));
    await tick(TRACEROUTE_TIMEOUT_MS - 1);
    expect(results).toEqual([]);
    await tick(1);
    expect(results).toEqual([{ status: 'noAnswer' }]);
  });

  it('sends nothing to ourselves, to everyone, or before the radio is ready', async () => {
    const { radio, client } = await start();
    await expect(client.traceroute(ALICE)).resolves.toEqual({ status: 'notSent' });
    await expect(client.traceroute(0xffffffff)).resolves.toEqual({ status: 'notSent' });
    await client.close();
    await expect(client.traceroute(BOB)).resolves.toEqual({ status: 'notSent' });
    expect(lastTraceroute(radio)).toBeUndefined();
  });

  it('settles a waiting check when the client closes', async () => {
    const { client } = await start();
    const result = client.traceroute(BOB);
    await tick(500);
    await client.close();
    await expect(result).resolves.toEqual({ status: 'notSent' });
  });
});
