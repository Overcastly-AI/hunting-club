// FakeRadio on the air through its public API: what it sends by itself (texts typed on the radio,
// its own position), the answers firmware sends unasked, and what other radios hear of it.

import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { Channel, Config, Mesh, Portnums } from '../protobufs';
import { BROADCAST_ADDR } from '../codec/radio';
import { decodeUtf8 } from '../runtime';
import { HUNT_POSITION_PRECISION, defaultLoRaConfig } from '../codec/channelUrl';
import { FakeAir, FakeRadio, TEST_PSK, type FakeRadioOptions } from '../transports/FakeTransport';
import { NODES, tick } from '../testing/fixtures';
import { airPacket, phoneOn } from '../testing/fakeRadioFixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

const sharing = (positionPrecision = HUNT_POSITION_PRECISION) =>
  create(Channel.ChannelSettingsSchema, {
    name: 'Test',
    psk: TEST_PSK,
    moduleSettings: { positionPrecision },
  });

/** Alice's and Bob's radios on one air, Bob's phone connected. */
async function onAir(
  alice: Partial<FakeRadioOptions> = {},
  bob: Partial<FakeRadioOptions> = {},
  air = new FakeAir(),
) {
  const aliceRadio = new FakeRadio({ nodeNum: NODES.alice, longName: 'Alice', ...alice });
  const bobRadio = new FakeRadio({ nodeNum: NODES.bob, longName: 'Bob', ...bob });
  air.attach(aliceRadio, bobRadio);
  const bobPhone = await phoneOn(bobRadio);
  return { air, aliceRadio, bobRadio, bobPhone };
}

const payloadOf = (p: Mesh.MeshPacket | undefined) =>
  p?.payloadVariant.case === 'decoded' ? p.payloadVariant.value : undefined;

/** A request with want_response, as Bob's phone sends it. */
const request = (port: Portnums.PortNum, payload = new Uint8Array()) => ({
  id: 55,
  portnum: port,
  payload,
  wantResponse: true,
});

describe('FakeRadio on the air: texts typed on the radio', () => {
  it('broadcasts one and the other radio hands it to its phone', async () => {
    const { aliceRadio, bobPhone } = await onAir({}, { validTime: false });
    const sent = aliceRadio.sendFromDevice('from the screen');
    await tick();
    expect(sent.heard).toEqual([NODES.bob]);
    const got = bobPhone.packets().at(-1)!;
    expect(got).toMatchObject({ from: NODES.alice, to: BROADCAST_ADDR, rxTime: 0, hopLimit: 3 });
    expect(decodeUtf8(payloadOf(got)!.payload)).toBe('from the screen');
  });

  it('sends nothing without a region, or on a disabled channel', async () => {
    const lora = create(Config.Config_LoRaConfigSchema, {
      ...defaultLoRaConfig(),
      region: Config.Config_LoRaConfig_RegionCode.UNSET,
    });
    const { aliceRadio, air } = await onAir({ lora });
    expect(aliceRadio.canTransmit).toBe(false);
    expect(aliceRadio.sendFromDevice('x')).toMatchObject({ heard: [], replies: new Map() });
    expect(aliceRadio.sendFromDevice('x', 5).heard).toEqual([]);
    expect(air.log).toEqual([]);
  });

  it('sends nothing with no air', () => {
    const radio = new FakeRadio({ nodeNum: NODES.alice });
    expect(radio.sendFromDevice('x')).toMatchObject({ heard: [], replies: new Map() });
  });

  it('is not heard on another frequency slot, or with another key', async () => {
    const other = create(Channel.ChannelSettingsSchema, { name: 'Other', psk: TEST_PSK });
    const { aliceRadio } = await onAir({}, { channels: [other] });
    expect(aliceRadio.airSlot).not.toBe(new FakeRadio({ nodeNum: 1, channels: [other] }).airSlot);
    expect(aliceRadio.sendFromDevice('x').heard).toEqual([]);
    const key = create(Channel.ChannelSettingsSchema, { name: 'Test', psk: Uint8Array.of(1) });
    const keyed = await onAir({}, { channels: [key] });
    expect(keyed.aliceRadio.sendFromDevice('x').heard).toEqual([]);
  });

  it('is heard once per relay copy, each a hop fewer', async () => {
    const { aliceRadio, bobPhone, air } = await onAir({}, {}, new FakeAir({ duplicates: 1 }));
    aliceRadio.sendFromDevice('x');
    expect(air.rebroadcast()).toEqual([NODES.bob]);
    await tick();
    expect(bobPhone.packets().map((p) => p.hopLimit)).toEqual([3, 2, 2]);
    expect(() => new FakeAir().rebroadcast()).toThrow('FakeAir: nothing to rebroadcast');
  });
});

describe('FakeRadio on the air: its own position', () => {
  it('sends none without a position, or with no channel sharing one', async () => {
    const { aliceRadio } = await onAir({ gps: { lat: 45, lon: -93 } });
    expect(aliceRadio.broadcastOwnPosition()).toBe(false);
    const none = await onAir({ channels: [sharing()] });
    expect(none.aliceRadio.broadcastOwnPosition()).toBe(false);
  });

  it('sends its GPS fix with the channel precision, and its phone sees it too', async () => {
    const { aliceRadio, bobPhone } = await onAir(
      { gps: { lat: 45, lon: -93 }, channels: [sharing()] },
      { channels: [sharing()] },
    );
    const alicePhone = await phoneOn(aliceRadio);
    expect(aliceRadio.broadcastOwnPosition()).toBe(true);
    await tick();
    const heard = fromBinary(Mesh.PositionSchema, payloadOf(bobPhone.packets().at(-1))!.payload);
    expect(heard).toMatchObject({
      latitudeI: 450000000,
      longitudeI: -930000000,
      precisionBits: HUNT_POSITION_PRECISION,
      locationSource: Mesh.Position_LocSource.LOC_INTERNAL,
    });
    expect(heard.time).toBe(Math.floor(Date.now() / 1000));
    expect(alicePhone.packets().at(-1)).toMatchObject({ from: NODES.alice, channel: 0 });
  });

  it("sends the phone's last position with no time when it has no GPS or clock", async () => {
    const { aliceRadio, bobPhone } = await onAir(
      { channels: [sharing()], validTime: false },
      { channels: [sharing()] },
    );
    aliceRadio.localPosition = create(Mesh.PositionSchema, { latitudeI: 1, longitudeI: 2 });
    expect(aliceRadio.broadcastOwnPosition()).toBe(true);
    await tick();
    const heard = fromBinary(Mesh.PositionSchema, payloadOf(bobPhone.packets().at(-1))!.payload);
    expect(heard).toMatchObject({ latitudeI: 1, longitudeI: 2, time: 0 });
  });

  it('reports false when its position went out but no radio can send it', async () => {
    const lora = create(Config.Config_LoRaConfigSchema, {
      ...defaultLoRaConfig(),
      txEnabled: false,
    });
    const { aliceRadio } = await onAir({ gps: { lat: 1, lon: 1 }, channels: [sharing()], lora });
    expect(aliceRadio.broadcastOwnPosition()).toBe(false);
  });
});

describe('FakeRadio on the air: answers firmware sends by itself', () => {
  it('answers a position request on its channel, once for every relay copy', async () => {
    const { bobPhone, air } = await onAir(
      { gps: { lat: 45, lon: -93 }, channels: [sharing()] },
      { channels: [sharing()] },
      new FakeAir({ duplicates: 1 }),
    );
    await bobPhone.send({ ...request(Portnums.PortNum.POSITION_APP), to: BROADCAST_ADDR });
    await tick();
    const answers = air.log.filter((p) => p.from === NODES.alice);
    expect(answers).toHaveLength(1);
    expect(answers[0]).toMatchObject({ to: NODES.bob, data: { requestId: 55 } });
  });

  it('never answers a position request on a channel that shares none', async () => {
    const { bobPhone, air } = await onAir({ gps: { lat: 45, lon: -93 } });
    await bobPhone.send(request(Portnums.PortNum.POSITION_APP));
    expect(air.log.filter((p) => p.from === NODES.alice)).toEqual([]);
  });
});

describe('FakeRadio on the air: node info', () => {
  it('answers a NodeInfo request with its own, once for every relay copy', async () => {
    const { bobRadio, bobPhone, air } = await onAir({}, {}, new FakeAir({ duplicates: 2 }));
    const user = toBinary(Mesh.UserSchema, bobRadio.user);
    await bobPhone.send(request(Portnums.PortNum.NODEINFO_APP, user));
    const answers = air.log.filter((p) => p.from === NODES.alice);
    expect(answers).toHaveLength(1);
    const info = fromBinary(Mesh.UserSchema, answers[0]!.data.payload);
    expect(info.longName).toBe('Alice');
    expect(answers[0]!.data.requestId).toBe(55);
  });

  it('learns node info from the air but keeps a key it already holds', async () => {
    const { aliceRadio, bobRadio, bobPhone } = await onAir(
      {},
      {},
      new FakeAir({ introduce: false }),
    );
    expect(aliceRadio.knownNodes.size).toBe(0);
    const firstKey = bobRadio.user.publicKey;
    await bobPhone.send({
      id: 60,
      portnum: Portnums.PortNum.NODEINFO_APP,
      payload: toBinary(Mesh.UserSchema, bobRadio.user),
    });
    expect(aliceRadio.knownNodes.get(NODES.bob)!.publicKey).toEqual(firstKey);
    bobRadio.regenerateKeys(new Uint8Array(32).fill(4));
    await bobPhone.handshake();
    await bobPhone.send({
      id: 61,
      portnum: Portnums.PortNum.NODEINFO_APP,
      payload: toBinary(Mesh.UserSchema, bobRadio.user),
    });
    expect(aliceRadio.knownNodes.get(NODES.bob)!.publicKey).toEqual(firstKey);
    await bobPhone.send({
      id: 62,
      portnum: Portnums.PortNum.NODEINFO_APP,
      payload: Uint8Array.of(0xff),
    });
    expect(aliceRadio.knownNodes.size).toBe(1);
  });
});

describe('FakeRadio on the air: what reaches the radio', () => {
  it('hears a direct packet for another node but keeps it from its phone', async () => {
    const { aliceRadio, bobPhone } = await onAir({ pki: false }, { pki: false });
    const before = bobPhone.packets().length;
    const rx = aliceRadio.receiveFromAir(airPacket({ from: NODES.carol, to: NODES.dave }), 3);
    expect(rx).toEqual({ heard: true });
    await tick();
    expect(bobPhone.packets()).toHaveLength(before);
  });

  it('cannot read a public-key packet for another node, and a radio with no keys cannot either', () => {
    const radio = new FakeRadio({ nodeNum: NODES.alice, pki: false });
    const pki = { senderKey: Uint8Array.of(1), recipientKey: Uint8Array.of(2) };
    expect(radio.receiveFromAir(airPacket({ to: NODES.carol, pki }), 3)).toEqual({ heard: false });
    const forUs = airPacket({ to: NODES.alice, pki });
    expect(radio.receiveFromAir(forUs, 3)).toEqual({
      heard: false,
      reply: { error: Mesh.Routing_Error.NO_CHANNEL, channel: { name: 'Test', psk: TEST_PSK } },
    });
    radio.channels[0] = undefined;
    expect(radio.receiveFromAir(forUs, 3)).toEqual({ heard: false });
  });

  it('never answers a want_ack packet it was not sent', () => {
    const radio = new FakeRadio({ nodeNum: NODES.alice });
    const other = { name: 'Test', psk: Uint8Array.of(9) };
    expect(radio.receiveFromAir(airPacket({ channel: other }), 3)).toEqual({ heard: false });
  });
});
