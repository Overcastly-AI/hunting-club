// FakeRadio through its public API, from a bare phone end (no MeshClient): its answers to the
// phone's packets (QueueStatus, Routing, the text rate limit, the TX queue, local admin).

import { create, toBinary } from '@bufbuild/protobuf';
import { Mesh, Portnums } from '../protobufs';
import { BROADCAST_ADDR } from '../codec/radio';
import { HUNTCLUB_PORT } from '../codec/appMessages';
import { FakeAir, FakeRadio, QUEUE_FULL_RES } from '../transports/FakeTransport';
import { NODES, tick } from '../testing/fixtures';
import { radioWithPhone, textPacket as text } from '../testing/fakeRadioFixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

describe("FakeRadio: acks for the phone's packets", () => {
  it('acks a broadcast and a direct message itself with no air', async () => {
    const { radio, phone } = await radioWithPhone({ pki: false });
    await phone.send(text(1, { wantAck: true }));
    await tick(3_000);
    await phone.send(text(2, { wantAck: true, to: NODES.bob }));
    expect(phone.queueStatus().map((q) => [q.res, q.meshPacketId])).toEqual([
      [0, 1],
      [0, 2],
    ]);
    expect(phone.routing()).toEqual([
      { requestId: 1, error: Mesh.Routing_Error.NONE, from: NODES.alice },
      { requestId: 2, error: Mesh.Routing_Error.NONE, from: NODES.bob },
    ]);
    expect(radio.sentPackets().map((p) => p.id)).toEqual([1, 2]);
  });

  it('gives a packet with no id one of its own', async () => {
    const { phone } = await radioWithPhone();
    await phone.send(text(0, { wantAck: true }));
    const [qs] = phone.queueStatus();
    expect(qs!.meshPacketId).not.toBe(0);
    expect(phone.routing()[0]!.requestId).toBe(qs!.meshPacketId);
  });

  it('never answers with ackMode none, and naks everything with nak', async () => {
    const { radio, phone } = await radioWithPhone({ ackMode: 'none' });
    await phone.send(text(1, { wantAck: true }));
    expect(phone.routing()).toEqual([]);
    radio.ackMode = 'nak';
    await tick(3_000);
    await phone.send(text(2, { wantAck: true }));
    expect(phone.routing().map((r) => r.error)).toEqual([Mesh.Routing_Error.MAX_RETRANSMIT]);
  });
});

describe('FakeRadio: the TX queue', () => {
  it('rate-limits texts per connection', async () => {
    const { radio, phone } = await radioWithPhone();
    await phone.send(text(1));
    await phone.send(text(2));
    expect(radio.rateLimited).toEqual([2]);
    expect(phone.routing()).toEqual([
      { requestId: 2, error: Mesh.Routing_Error.RATE_LIMIT_EXCEEDED, from: NODES.alice },
    ]);
    await phone.handshake();
    await phone.send(text(3));
    expect(radio.rateLimited).toEqual([2]);
  });

  it('reports a full TX queue until it drains', async () => {
    const { radio, phone } = await radioWithPhone({ queueSize: 1, drainTxQueue: false });
    await phone.send(text(1));
    await tick(3_000);
    await phone.send(text(2));
    expect(phone.queueStatus().map((q) => [q.res, q.free])).toEqual([
      [0, 0],
      [QUEUE_FULL_RES, 0],
    ]);
    radio.drainQueue();
    await tick();
    expect(phone.queueStatus().at(-1)).toMatchObject({ res: 0, free: 1, maxlen: 1 });
  });

  it('stops at a refusing QueueStatus, and sends none when told not to', async () => {
    const { radio, phone } = await radioWithPhone({ queueStatusRes: 3, sendQueueStatus: false });
    await phone.send(text(1, { wantAck: true }));
    expect(phone.queueStatus()).toEqual([]);
    expect(phone.routing()).toEqual([]);
    radio.sendQueueStatus = true;
    await tick(3_000);
    await phone.send(text(2, { wantAck: true }));
    expect(phone.queueStatus().map((q) => q.res)).toEqual([3]);
  });
});

describe('FakeRadio: packets firmware refuses or keeps', () => {
  it('refuses a packet on a disabled channel, and a direct message to an unknown key', async () => {
    const { phone } = await radioWithPhone();
    await phone.send(text(1, { channel: 3 }));
    await phone.send({ ...text(2, { to: NODES.bob }), portnum: HUNTCLUB_PORT });
    expect(phone.routing().map((r) => r.error)).toEqual([
      Mesh.Routing_Error.NO_CHANNEL,
      Mesh.Routing_Error.PKI_SEND_FAIL_PUBLIC_KEY,
    ]);
    expect(phone.queueStatus().map((q) => q.res)).toEqual([
      Mesh.Routing_Error.NO_CHANNEL,
      Mesh.Routing_Error.PKI_SEND_FAIL_PUBLIC_KEY,
    ]);
  });

  it("takes the phone's position as its own unless it has a fixed one", async () => {
    const { radio, phone } = await radioWithPhone();
    const at = create(Mesh.PositionSchema, { latitudeI: 450000000, longitudeI: -930000000 });
    const position = (id: number) => ({
      id,
      to: NODES.alice,
      portnum: Portnums.PortNum.POSITION_APP,
      payload: toBinary(Mesh.PositionSchema, at),
      wantAck: true,
    });
    await phone.send(position(1));
    expect(radio.localPosition).toMatchObject({ latitudeI: 450000000 });
    expect(phone.routing()).toEqual([]);
    await phone.send({ ...position(2), payload: Uint8Array.of(0xff) });
    expect(radio.localPosition).toMatchObject({ latitudeI: 450000000 });
    radio.position.fixedPosition = true;
    radio.localPosition = undefined;
    await phone.send(position(3));
    expect(radio.localPosition).toBeUndefined();
    expect(phone.routing().map((r) => r.requestId)).toEqual([3]);
  });
});

describe('FakeRadio: local admin from the phone', () => {
  it('answers a refused local admin write with NO_RESPONSE and logs nothing', async () => {
    const { radio, phone } = await radioWithPhone();
    radio.refuseAdmin = () => true;
    await phone.admin({ payloadVariant: { case: 'beginEditSettings', value: true } });
    expect(radio.adminLog).toEqual([]);
    expect(radio.editing).toBe(false);
    expect(phone.routing()).toEqual([
      { requestId: 900, error: Mesh.Routing_Error.NO_RESPONSE, from: NODES.alice },
    ]);
  });

  it('answers an admin write to node 0, and one with no response asked for, as firmware', async () => {
    const { radio, phone } = await radioWithPhone();
    await phone.send({
      id: 3,
      to: 0,
      portnum: Portnums.PortNum.ADMIN_APP,
      payload: Uint8Array.of(),
    });
    expect(radio.adminLog).toHaveLength(1);
    expect(phone.routing()).toEqual([]);
    expect(radio.sentPackets().at(-1)!.to).toBe(0);
  });
});

describe('FakeRadio: keys and the air', () => {
  it('keeps a new public key, as after a factory reset', () => {
    const radio = new FakeRadio({ nodeNum: NODES.alice, longName: 'Alice' });
    radio.regenerateKeys(Uint8Array.of(9));
    expect(radio.user).toMatchObject({ longName: 'Alice', publicKey: Uint8Array.of(9) });
  });

  it('naks a broadcast with want_ack that no radio on the air heard', async () => {
    const { radio, phone } = await radioWithPhone();
    new FakeAir().attach(radio);
    await phone.send(text(1, { wantAck: true, to: BROADCAST_ADDR }));
    expect(phone.routing().map((r) => r.error)).toEqual([Mesh.Routing_Error.MAX_RETRANSMIT]);
  });
});
