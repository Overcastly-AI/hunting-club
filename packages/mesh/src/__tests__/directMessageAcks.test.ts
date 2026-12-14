// Direct messages: acks, resends after a lost ack, node info and delivery problems.

import { create, toBinary } from '@bufbuild/protobuf';
import { Mesh, Portnums } from '../protobufs';
import { NODE_INFO_REQUEST_INTERVAL_MS } from '../MeshClient';
import { fakePublicKey } from '../transports/FakeTransport';
import { NODES, collect, tick } from '../testing/fixtures';
import { BROADCAST_ADDR, PUBLIC_KEY_BYTES } from '../codec/radio';
import { queueRejection, routingProblem } from '../delivery';

import { fakeTimers } from '../testing/timers';

import { TEXT_GAP, sendDirect } from '../testing/directMessageFixtures';
import { ALICE, BOB, pair } from '../testing/meshClientFixtures';

fakeTimers();

describe('acks for a direct message', () => {
  it('a relay’s implicit ack does not settle it; the destination’s ack or error does', async () => {
    const { aliceRadio, alice } = await pair({ alice: { ackMode: 'none' } });
    const h = sendDirect(alice, BOB);
    const ok = sendDirect(alice, BOB, 'second');
    await tick(3_000);
    let settled = false;
    void h.result.then(() => (settled = true));
    aliceRadio.injectRouting(h.id, Mesh.Routing_Error.NONE); // heard a relay pass it on
    await tick();
    expect(settled).toBe(false);
    aliceRadio.injectRouting(h.id, Mesh.Routing_Error.NO_CHANNEL, BOB);
    await tick();
    await expect(h.result).resolves.toMatchObject({ status: 'failed', problem: 'unreadable' });

    aliceRadio.injectRouting(ok.id, Mesh.Routing_Error.NONE, BOB);
    await tick();
    await expect(ok.result).resolves.toEqual({ status: 'acked', by: BOB, implicit: false });
  });

  it('an ack from a node other than the destination does not settle it', async () => {
    const { aliceRadio, alice } = await pair({ alice: { ackMode: 'none' } });
    const h = sendDirect(alice, BOB);
    await tick(3_000);
    let settled = false;
    void h.result.then(() => (settled = true));
    aliceRadio.injectRouting(h.id, Mesh.Routing_Error.NONE, NODES.carol);
    await tick();
    expect(settled).toBe(false);
    aliceRadio.injectRouting(h.id, Mesh.Routing_Error.NONE, BOB);
    await tick();
    await expect(h.result).resolves.toEqual({ status: 'acked', by: BOB, implicit: false });
  });

  it('a broadcast still settles on the implicit ack', async () => {
    const { aliceRadio, alice } = await pair({ alice: { ackMode: 'none' } });
    const h = alice.sendText('All quiet', { wantAck: true });
    await tick(300);
    aliceRadio.injectRouting(h.id, Mesh.Routing_Error.NONE);
    await tick();
    await expect(h.result).resolves.toEqual({ status: 'acked', by: ALICE, implicit: true });
  });
});

describe('a resend after a lost ack', () => {
  it('goes out under the first try’s packet id, so the other phone shows it once and its ack settles it', async () => {
    // Bob's radio got the text, but its ack never came back: Alice's radio gives up.
    const { aliceRadio, alice, bob } = await pair({ alice: { ackMode: 'nak' } });
    const atBob = collect(bob, 'text');
    const first = sendDirect(alice, BOB);
    await tick(300);
    await expect(first.result).resolves.toMatchObject({ status: 'failed', problem: 'no-answer' });

    aliceRadio.ackMode = 'auto';
    const again = alice.sendText('Meet at the truck', { to: BOB, wantAck: true, id: first.id });
    await tick(TEXT_GAP);
    expect(again.id).toBe(first.id);
    // Encoded as a plain text packet under the same id: what a stock client reads.
    const written = aliceRadio.sentPackets().filter((p) => p.to === BOB);
    expect(written.map((p) => p.id)).toEqual([first.id, first.id]);
    expect(
      written.map((p) => p.payloadVariant.case === 'decoded' && p.payloadVariant.value.portnum),
    ).toEqual([Portnums.PortNum.TEXT_MESSAGE_APP, Portnums.PortNum.TEXT_MESSAGE_APP]);
    await expect(again.result).resolves.toEqual({ status: 'acked', by: BOB, implicit: false });
    expect(atBob).toHaveLength(1);
  });

  it('under a new packet id, the other phone would show it twice', async () => {
    const { aliceRadio, alice, bob } = await pair({ alice: { ackMode: 'nak' } });
    const atBob = collect(bob, 'text');
    sendDirect(alice, BOB);
    await tick(300);
    aliceRadio.ackMode = 'auto';
    sendDirect(alice, BOB);
    await tick(TEXT_GAP);
    expect(atBob).toHaveLength(2);
  });
});

describe('requestNodeInfo', () => {
  it('sends our node info straight to the node with want_response, at most once per interval', async () => {
    const { aliceRadio, alice } = await pair();
    expect(alice.requestNodeInfo(BOB)).toBeDefined();
    expect(alice.requestNodeInfo(BOB)).toBeUndefined();
    expect(alice.requestNodeInfo(ALICE)).toBeUndefined();
    expect(alice.requestNodeInfo(BROADCAST_ADDR)).toBeUndefined();
    await tick(300);
    const sent = aliceRadio.sentPackets().filter((p) => p.to === BOB);
    expect(sent).toHaveLength(1);
    const data = sent[0]!.payloadVariant.value as Mesh.Data;
    expect(data.portnum).toBe(Portnums.PortNum.NODEINFO_APP);
    expect(data.wantResponse).toBe(true);

    await tick(NODE_INFO_REQUEST_INTERVAL_MS);
    expect(alice.requestNodeInfo(BOB)).toBeDefined();
  });
});

describe('node info keys on the phone', () => {
  it('keeps the first public key heard for a node, as the radio does', async () => {
    const { aliceRadio, alice } = await pair();
    const first = alice.nodes.get(BOB)?.user?.publicKey;
    expect(first).toHaveLength(PUBLIC_KEY_BYTES);
    const user = create(Mesh.UserSchema, {
      id: '!b0b00002',
      longName: 'Bob again',
      publicKey: fakePublicKey(1),
    });
    aliceRadio.injectData(BOB, Portnums.PortNum.NODEINFO_APP, toBinary(Mesh.UserSchema, user));
    await tick();
    expect(alice.nodes.get(BOB)?.user?.longName).toBe('Bob again');
    expect(alice.nodes.get(BOB)?.user?.publicKey).toEqual(first);
  });

  it('decodes a received public-key packet’s flag and key, and leaves them off others', async () => {
    const { aliceRadio, alice } = await pair();
    const heard = collect(alice, 'heard');
    aliceRadio.injectPacket({
      from: BOB,
      to: ALICE,
      id: 0x77,
      channel: 0,
      pkiEncrypted: true,
      publicKey: fakePublicKey(BOB),
      payloadVariant: {
        case: 'decoded',
        value: { portnum: Portnums.PortNum.TEXT_MESSAGE_APP, payload: Uint8Array.of(0x68) },
      },
    });
    aliceRadio.injectText(BOB, 'h', { id: 0x78 });
    await tick();
    expect(heard.map((h) => h.pkiEncrypted)).toEqual([true, undefined]);
  });
});

describe('delivery problems', () => {
  it('names the problem behind each Routing error', () => {
    const E = Mesh.Routing_Error;
    expect(routingProblem(E.PKI_SEND_FAIL_PUBLIC_KEY)).toBe('peer-unknown');
    expect(routingProblem(E.PKI_FAILED)).toBe('peer-unknown');
    expect(routingProblem(E.PKI_UNKNOWN_PUBKEY)).toBe('peer-does-not-know-us');
    expect(routingProblem(E.NO_CHANNEL)).toBe('unreadable');
    expect(routingProblem(E.NO_CHANNEL, true)).toBe('radio');
    expect(routingProblem(E.MAX_RETRANSMIT)).toBe('no-answer');
    expect(routingProblem(E.TIMEOUT)).toBe('no-answer');
    expect(routingProblem(E.RATE_LIMIT_EXCEEDED)).toBe('busy');
    expect(routingProblem(E.DUTY_CYCLE_LIMIT)).toBe('busy');
    expect(routingProblem(E.TOO_LARGE)).toBe('too-large');
    expect(routingProblem(E.NO_INTERFACE)).toBe('radio');
    expect(routingProblem(250)).toBe('radio');
  });

  it('reads a QueueStatus result as the Routing error firmware returns, or its own error codes', () => {
    expect(queueRejection(Mesh.Routing_Error.PKI_SEND_FAIL_PUBLIC_KEY)).toEqual({
      code: 39,
      reason: 'PKI_SEND_FAIL_PUBLIC_KEY',
      problem: 'peer-unknown',
    });
    expect(queueRejection(Mesh.Routing_Error.NO_CHANNEL)).toMatchObject({ problem: 'radio' });
    expect(queueRejection(Mesh.Routing_Error.TOO_LARGE)).toMatchObject({ problem: 'too-large' });
    expect(queueRejection(32)).toEqual({ code: 32, reason: 'QUEUE_32', problem: 'busy' });
    // 34 is ERRNO_DISABLED here, not PKI_FAILED (we never ask for public-key encryption).
    expect(queueRejection(34)).toEqual({ code: 34, reason: 'QUEUE_34', problem: 'radio' });
  });
});
