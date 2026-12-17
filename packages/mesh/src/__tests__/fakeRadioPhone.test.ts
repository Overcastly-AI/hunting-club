// PhonePackets on its own: FakeRadio's answers to the phone's packets, with the link, local admin
// and the air stood in for.

import { create } from '@bufbuild/protobuf';
import { Mesh, Portnums } from '../protobufs';
import { buildDataPacket, encodeAdmin, type DataPacketInit } from '../codec/radio';
import { HUNTCLUB_PORT } from '../codec/appMessages';
import { FakeAir, type AirPacket, type AirResult } from '../transports/FakeTransport';
import { PhonePackets } from '../transports/fakeRadioPhone';
import type { RadioControls } from '../transports/fakeRadioTypes';
import { NODES, tick } from '../testing/fixtures';
import { controlsWith, phoneFrames, radioState, textPacket } from '../testing/fakeRadioFixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

const nothingHeard = (): AirResult => ({ heard: [], replies: new Map() });

function setup(controls: Partial<RadioControls> = {}) {
  const state = radioState();
  const phone = phoneFrames();
  const deps = {
    state,
    controls: controlsWith(controls),
    link: { deliverRaw: phone.receive },
    applyAdmin: jest.fn(),
    transmit: jest.fn((_air: FakeAir, _p: AirPacket) => nothingHeard()),
    sendOurNodeInfo: jest.fn(),
  };
  const packets = new PhonePackets(deps);
  const handle = async (init: DataPacketInit) => {
    packets.handle(create(Mesh.MeshPacketSchema, buildDataPacket(init)));
    await tick();
  };
  return { ...deps, packets, phone, handle };
}

/** Bob's radio on the air, answering a direct message with `error` on the Test channel. */
function bobAnswers(
  s: ReturnType<typeof setup>,
  error: Mesh.Routing_Error,
  psk = s.state.channels[0]!.settings!.psk,
) {
  s.state.air = new FakeAir();
  s.transmit.mockReturnValue({
    heard: [NODES.bob],
    replies: new Map([[NODES.bob, { error, channel: { name: 'Test', psk } }]]),
  });
}

describe('PhonePackets: local admin', () => {
  it('applies it and answers when asked to', async () => {
    const s = setup();
    const payload = encodeAdmin({ payloadVariant: { case: 'beginEditSettings', value: true } });
    await s.handle({ id: 5, to: 0, portnum: Portnums.PortNum.ADMIN_APP, payload, wantAck: true });
    expect(s.applyAdmin).toHaveBeenCalledWith(
      expect.objectContaining({ payloadVariant: { case: 'beginEditSettings', value: true } }),
    );
    expect(s.phone.routing()).toEqual([
      { requestId: 5, error: Mesh.Routing_Error.NONE, from: NODES.alice },
    ]);
    expect(s.transmit).not.toHaveBeenCalled();
  });
});

describe('PhonePackets: direct messages on the air', () => {
  it('encrypts to the key it holds and reports the destination ack', async () => {
    const s = setup();
    s.state.knownNodes.set(
      NODES.bob,
      create(Mesh.UserSchema, { publicKey: new Uint8Array(32).fill(2) }),
    );
    bobAnswers(s, Mesh.Routing_Error.NONE);
    await s.handle({ ...textPacket(6, { to: NODES.bob, wantAck: true }), portnum: HUNTCLUB_PORT });
    expect(s.transmit.mock.calls[0]![1]).toMatchObject({
      to: NODES.bob,
      pki: { senderKey: s.state.user.publicKey, recipientKey: new Uint8Array(32).fill(2) },
    });
    expect(s.phone.routing()).toEqual([
      { requestId: 6, error: Mesh.Routing_Error.NONE, from: NODES.bob },
    ]);
  });

  it('sends its node info to a destination that had no key for it', async () => {
    const s = setup();
    bobAnswers(s, Mesh.Routing_Error.PKI_UNKNOWN_PUBKEY);
    s.state.knownNodes.set(NODES.bob, create(Mesh.UserSchema, { publicKey: new Uint8Array(32) }));
    await s.handle({ ...textPacket(7, { to: NODES.bob, wantAck: true }), portnum: HUNTCLUB_PORT });
    expect(s.sendOurNodeInfo).toHaveBeenCalledWith(
      NODES.bob,
      expect.objectContaining({ name: 'Test' }),
    );
  });

  it('gives up on an answer it cannot read', async () => {
    const s = setup();
    bobAnswers(s, Mesh.Routing_Error.NONE, Uint8Array.of(1));
    s.state.knownNodes.set(NODES.bob, create(Mesh.UserSchema, { publicKey: new Uint8Array(32) }));
    await s.handle({ ...textPacket(8, { to: NODES.bob, wantAck: true }), portnum: HUNTCLUB_PORT });
    expect(s.phone.routing().map((r) => r.error)).toEqual([Mesh.Routing_Error.MAX_RETRANSMIT]);
    expect(s.sendOurNodeInfo).not.toHaveBeenCalled();
  });
});

describe('PhonePackets: the TX queue and the rate limit', () => {
  it('drains the queue with a QueueStatus of all slots free', async () => {
    const s = setup({ drainTxQueue: false });
    await s.handle(textPacket(1));
    expect(s.state.txInFlight).toBe(1);
    s.packets.drain();
    await tick();
    expect(s.state.txInFlight).toBe(0);
    expect(s.phone.queueStatus().at(-1)).toMatchObject({ res: 0, free: s.state.queueSize });
  });

  it('starts the text rate limit over on a new connection', async () => {
    const s = setup();
    await s.handle(textPacket(1));
    s.packets.newConnection();
    await s.handle(textPacket(2));
    expect(s.state.rateLimited).toEqual([]);
    await s.handle(textPacket(3));
    expect(s.state.rateLimited).toEqual([3]);
  });

  it('never rate-limits with the limit off', async () => {
    const s = setup({ textRateLimitMs: 0 });
    await s.handle(textPacket(1));
    await s.handle(textPacket(2));
    expect(s.state.rateLimited).toEqual([]);
  });
});
