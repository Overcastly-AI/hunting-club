// RadioOnAir on its own: what FakeRadio makes of packets on the air and what it sends by itself,
// with the phone link and the air stood in for.

import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { Channel, Mesh, Portnums } from '../protobufs';
import { HUNT_POSITION_PRECISION } from '../codec/channelUrl';
import { decodeFromRadio } from '../codec/radio';
import { FakeAir, type AirPacket, type AirResult } from '../transports/FakeTransport';
import { RadioOnAir } from '../transports/fakeRadioAir';
import type { RadioControls } from '../transports/fakeRadioTypes';
import { NODES } from '../testing/fixtures';
import { airPacket, controlsWith, radioState } from '../testing/fakeRadioFixtures';

const heardByBob = (): AirResult => ({ heard: [NODES.bob], replies: new Map() });

function setup(controls: Partial<RadioControls> = {}) {
  const state = radioState();
  state.air = new FakeAir();
  const link = { deliverPacket: jest.fn(), injectData: jest.fn() };
  const transmit = jest.fn((_air: FakeAir, _p: AirPacket) => heardByBob());
  const air = new RadioOnAir({ state, controls: controlsWith(controls), link, transmit });
  /** The packets handed to the phone, decoded. */
  const delivered = () =>
    link.deliverPacket.mock.calls.map(
      ([b]: [Uint8Array]) => decodeFromRadio(b)!.payloadVariant.value as Mesh.MeshPacket,
    );
  const sent = () => transmit.mock.calls.map(([, p]) => p);
  return { state, link, transmit, air, delivered, sent };
}

describe('RadioOnAir: public-key direct messages', () => {
  const bobKey = new Uint8Array(32).fill(3);
  const pkiTo = (recipientKey: Uint8Array, senderKey = bobKey) =>
    airPacket({ to: NODES.alice, pki: { senderKey, recipientKey } });

  it('decrypts one with the keys it holds, on channel 0', () => {
    const s = setup();
    s.state.knownNodes.set(NODES.bob, create(Mesh.UserSchema, { publicKey: bobKey }));
    const rx = s.air.receive(pkiTo(s.state.user.publicKey), 2);
    expect(rx).toMatchObject({ heard: true, reply: { error: Mesh.Routing_Error.NONE } });
    expect(s.delivered()[0]).toMatchObject({ channel: 0, pkiEncrypted: true, hopLimit: 2 });
  });

  it('answers PKI_UNKNOWN_PUBKEY without the sender key, NO_CHANNEL for an old key', () => {
    const s = setup();
    const error = (p: ReturnType<typeof pkiTo>) => s.air.receive(p, 3).reply?.error;
    expect(error(pkiTo(s.state.user.publicKey))).toBe(Mesh.Routing_Error.PKI_UNKNOWN_PUBKEY);
    s.state.knownNodes.set(NODES.bob, create(Mesh.UserSchema, { publicKey: bobKey }));
    expect(error(pkiTo(new Uint8Array(32)))).toBe(Mesh.Routing_Error.NO_CHANNEL);
    expect(error(pkiTo(s.state.user.publicKey, new Uint8Array(32)))).toBe(
      Mesh.Routing_Error.NO_CHANNEL,
    );
    expect(s.delivered()).toEqual([]);
  });

  it('rejects a direct text that was not encrypted to its key', () => {
    const s = setup();
    expect(s.air.receive(airPacket({ to: NODES.alice }), 3).reply?.error).toBe(
      Mesh.Routing_Error.NO_CHANNEL,
    );
  });
});

describe('RadioOnAir: what it hands its phone', () => {
  it('stamps a packet with no time when the radio has no clock', () => {
    const s = setup({ validTime: false });
    s.air.receive(airPacket(), 1);
    expect(s.delivered()[0]).toMatchObject({ rxTime: 0, hopLimit: 1, channel: 0 });
  });
});

describe('RadioOnAir: node info', () => {
  it('sends none with no air, and makes up no packet id for it', () => {
    const s = setup();
    s.state.air = undefined;
    const next = s.state.nextId();
    s.air.sendOurNodeInfo(NODES.bob, { name: 'Test', psk: new Uint8Array(32) });
    expect(s.transmit).not.toHaveBeenCalled();
    expect(s.state.nextId()).toBe(next + 1);
  });

  it('answers a node-info request once, with its user', () => {
    const s = setup();
    const request = airPacket({
      data: create(Mesh.DataSchema, { portnum: Portnums.PortNum.NODEINFO_APP, wantResponse: true }),
    });
    s.air.receive(request, 3);
    s.air.receive(request, 2);
    expect(s.sent()).toHaveLength(1);
    expect(fromBinary(Mesh.UserSchema, s.sent()[0]!.data.payload).id).toBe(s.state.user.id);
  });
});

describe('RadioOnAir: its own position', () => {
  it('sends its GPS fix on the sharing channel and hands its phone a copy', () => {
    const s = setup({ gps: { lat: 1, lon: 2 } });
    s.state.channels[0]!.settings!.moduleSettings = create(Channel.ModuleSettingsSchema, {
      positionPrecision: HUNT_POSITION_PRECISION,
    });
    expect(s.air.broadcastOwnPosition()).toBe(true);
    const position = fromBinary(Mesh.PositionSchema, s.sent()[0]!.data.payload);
    expect(position).toMatchObject({ latitudeI: 10000000, longitudeI: 20000000 });
    expect(s.link.injectData).toHaveBeenCalledWith(
      NODES.alice,
      Portnums.PortNum.POSITION_APP,
      toBinary(Mesh.PositionSchema, position),
      { channel: 0 },
    );
  });
});
