// Receiver on its own: de-duplication, what each port's packet becomes, and Routing replies.

import { create, toBinary } from '@bufbuild/protobuf';
import { Mesh, Portnums } from '../protobufs';
import { encodeRouting } from '../codec/radio';
import { AppMessageType, HUNTCLUB_PORT, encodeAppMessage } from '../codec/appPort';
import { encodeDeviceMetrics } from '../codec/telemetry';
import { encodeUtf8 } from '../runtime';
import { NodeDb } from '../nodeDb';
import { Receiver } from '../receiver';
import { emittedOf, livePacket, testContext } from '../testing/collaboratorFixtures';
import { NODES } from '../testing/fixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

const { alice: ALICE, bob: BOB } = NODES;
const PING = { type: AppMessageType.CheckOut, id: 11, sender: BOB, checkInId: 5 } as const;

function setup() {
  const context = testContext();
  const db = new NodeDb(context);
  db.applyMyInfo(ALICE);
  const replies = { acked: jest.fn(), failed: jest.fn() };
  const traceroutes = { answer: jest.fn() };
  const receiver = new Receiver({ ...context, dedupTtlMs: 60_000, db, replies, traceroutes });
  return { context, db, replies, traceroutes, receiver };
}

describe('Receiver: de-duplication and hearing', () => {
  it('passes each packet on once, and notes when and how well it heard the sender', () => {
    const { context, db, receiver } = setup();
    const p = livePacket(BOB, Portnums.PortNum.TEXT_MESSAGE_APP, encodeUtf8('hi'), {
      id: 7,
      rxSnr: 5,
      rxRssi: -80,
      to: ALICE,
    });
    receiver.handlePacket(p);
    receiver.handlePacket(p);
    expect(emittedOf(context.emitted, 'text')).toMatchObject([{ text: 'hi', isDirect: true }]);
    expect(emittedOf(context.emitted, 'heard')).toHaveLength(1);
    expect(db.nodes.get(BOB)).toMatchObject({ snr: 5, rssi: -80 });
    expect(context.events).toContain('rx.duplicate');
  });

  it('ignores packets for a channel we lack, and hears nothing from our own radio', () => {
    const { context, receiver } = setup();
    receiver.handlePacket(create(Mesh.MeshPacketSchema, { from: BOB, id: 3 }));
    receiver.handlePacket(livePacket(ALICE, Portnums.PortNum.TEXT_MESSAGE_APP, encodeUtf8('x')));
    expect(emittedOf(context.emitted, 'heard')).toEqual([]);
    expect(emittedOf(context.emitted, 'text')).toHaveLength(1);
  });
});

describe('Receiver: ports', () => {
  it('keeps a live position on the node and keeps it again after forgetPosition', () => {
    const { context, db, receiver } = setup();
    db.forgetPosition(BOB);
    const position = create(Mesh.PositionSchema, { latitudeI: 455_000_000, longitudeI: 10 });
    receiver.handlePacket(
      livePacket(BOB, Portnums.PortNum.POSITION_APP, toBinary(Mesh.PositionSchema, position)),
    );
    expect(emittedOf(context.emitted, 'position')).toMatchObject([{ lat: 45.5 }]);
    expect(db.nodes.get(BOB)?.position).toBeDefined();
  });

  it('keeps telemetry from our own radio (from 0) on our node', () => {
    const { db, receiver } = setup();
    receiver.handlePacket(
      livePacket(0, Portnums.PortNum.TELEMETRY_APP, encodeDeviceMetrics({ batteryLevel: 70 })),
    );
    expect(db.nodes.get(ALICE)?.deviceMetrics?.batteryLevel).toBe(70);
  });

  it('never lets node info replace a public key it already has', () => {
    const { db, receiver } = setup();
    const key = new Uint8Array(32).fill(3);
    const user = (publicKey: Uint8Array) =>
      toBinary(Mesh.UserSchema, create(Mesh.UserSchema, { longName: 'Bob', publicKey }));
    receiver.handlePacket(livePacket(BOB, Portnums.PortNum.NODEINFO_APP, user(key), { id: 1 }));
    receiver.handlePacket(
      livePacket(BOB, Portnums.PortNum.NODEINFO_APP, user(new Uint8Array(32)), { id: 2 }),
    );
    expect(db.nodes.get(BOB)?.user?.publicKey).toEqual(key);
  });

  it('hands traceroute answers to the traceroute tracker', () => {
    const { traceroutes, receiver } = setup();
    receiver.handlePacket(livePacket(BOB, Portnums.PortNum.TRACEROUTE_APP, new Uint8Array()));
    expect(traceroutes.answer).toHaveBeenCalledTimes(1);
  });
});

describe('Receiver: app messages', () => {
  it('passes the first copy on as new and a repeat as a repeat', () => {
    const { context, receiver } = setup();
    const payload = encodeAppMessage(PING);
    receiver.handlePacket(livePacket(BOB, HUNTCLUB_PORT, payload, { id: 1 }));
    receiver.handlePacket(livePacket(BOB, HUNTCLUB_PORT, payload, { id: 2 }));
    expect(emittedOf(context.emitted, 'appMessage')).toHaveLength(1);
    expect(emittedOf(context.emitted, 'appMessageRepeat')).toHaveLength(1);
  });

  it('takes our own sent message coming back as a repeat', () => {
    const { context, receiver } = setup();
    receiver.noteSent(PING);
    receiver.handlePacket(livePacket(BOB, HUNTCLUB_PORT, encodeAppMessage(PING)));
    expect(emittedOf(context.emitted, 'appMessage')).toEqual([]);
    expect(emittedOf(context.emitted, 'appMessageRepeat')).toHaveLength(1);
  });

  it('drops a message whose sender is not the node that sent it', () => {
    const { context, receiver } = setup();
    receiver.handlePacket(livePacket(NODES.carol, HUNTCLUB_PORT, encodeAppMessage(PING)));
    expect(emittedOf(context.emitted, 'appMessage')).toEqual([]);
    expect(context.events).toContain('rx.appMessageSenderMismatch');
  });
});

describe('Receiver: Routing replies', () => {
  const routing = (error: Mesh.Routing_Error, from: number, requestId: number) =>
    livePacket(from, Portnums.PortNum.ROUTING_APP, encodeRouting(error), { requestId, id: 0 });

  it('hands an ack to the send queue and emits it, implicit when from our radio', () => {
    const { context, replies, receiver } = setup();
    receiver.handlePacket(routing(Mesh.Routing_Error.NONE, ALICE, 40));
    receiver.handlePacket(routing(Mesh.Routing_Error.NONE, BOB, 41));
    expect(replies.acked.mock.calls).toEqual([
      [40, ALICE, true],
      [41, BOB, false],
    ]);
    expect(emittedOf(context.emitted, 'ack')).toEqual([
      { packetId: 40, by: ALICE, implicit: true },
      { packetId: 41, by: BOB, implicit: false },
    ]);
  });

  it('hands a nak to the send queue and emits it, with its reason and who sent it', () => {
    const { context, replies, receiver } = setup();
    receiver.handlePacket(routing(Mesh.Routing_Error.MAX_RETRANSMIT, ALICE, 42));
    const failed = replies.failed.mock.calls[0];
    expect(failed?.[0]).toBe(42);
    expect(failed?.[1]).toMatchObject({
      status: 'failed',
      code: Mesh.Routing_Error.MAX_RETRANSMIT,
    });
    expect(emittedOf(context.emitted, 'nak')).toMatchObject([{ packetId: 42, by: ALICE }]);
  });
});
