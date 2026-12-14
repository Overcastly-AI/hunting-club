/**
 * Direct messages as stock firmware 2.5+ sends them: encrypted to the destination's public key
 * (FakeTransport models Router::perhapsEncode / perhapsDecode and ReliableRouter's replies).
 */
import { create, toBinary } from '@bufbuild/protobuf';
import { Channel, Mesh, Portnums } from '../protobufs';
import { MeshClient, NODE_INFO_REQUEST_INTERVAL_MS } from '../MeshClient';
import { FakeAir, FakeRadio, TEST_PSK, fakePublicKey } from '../transports/FakeTransport';
import { NODES, collect, createClient, tick } from '../testing/fixtures';
import { AppMessageType, SharedShapeKind, type AppMessage } from '../codec/appPort';
import { BROADCAST_ADDR, PUBLIC_KEY_BYTES } from '../codec/radio';
import { queueRejection, routingProblem } from '../delivery';
import { FIRMWARE_TEXT_RATE_LIMIT_MS } from '../firmware';

const { alice: ALICE, bob: BOB } = NODES;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const PARTY = create(Channel.ChannelSettingsSchema, { name: 'Party', psk: TEST_PSK });

type RadioSetup = ConstructorParameters<typeof FakeRadio>[0];

/**
 * Alice and Bob on one air; `before` runs after their radios have swapped node info and before
 * the phones connect (so the phones' node lists show what the radios hold).
 */
async function pair(
  opts: { alice?: Partial<RadioSetup>; bob?: Partial<RadioSetup> } = {},
  before: (radios: { aliceRadio: FakeRadio; bobRadio: FakeRadio }) => void = () => undefined,
) {
  const aliceRadio = new FakeRadio({ nodeNum: ALICE, longName: 'Alice', ...opts.alice });
  const bobRadio = new FakeRadio({ nodeNum: BOB, longName: 'Bob', ...opts.bob });
  const air = new FakeAir().attach(aliceRadio, bobRadio);
  before({ aliceRadio, bobRadio });
  const alice = createClient(aliceRadio);
  const bob = createClient(bobRadio);
  await alice.connect();
  await bob.connect();
  await tick();
  return { air, aliceRadio, bobRadio, alice, bob };
}

/** Long enough for the client's spacing between two texts (the firmware's rate limit). */
const TEXT_GAP = FIRMWARE_TEXT_RATE_LIMIT_MS + 1_000;

const sendDirect = (from: MeshClient, to: number, text = 'Meet at the truck') =>
  from.sendText(text, { to, wantAck: true });

describe('direct messages on firmware 2.5+ (public-key encrypted)', () => {
  it('reach the destination as a direct message on channel 0 and settle on its own ack', async () => {
    const { air, alice, bob } = await pair();
    const atBob = collect(bob, 'text');
    const h = sendDirect(alice, BOB);
    await tick(300);

    expect(air.log.at(-1)?.pki).toBeDefined();
    expect(atBob).toEqual([
      expect.objectContaining({
        from: ALICE,
        to: BOB,
        channel: 0,
        isDirect: true,
        pkiEncrypted: true,
        text: 'Meet at the truck',
      }),
    ]);
    await expect(h.result).resolves.toEqual({ status: 'acked', by: BOB, implicit: false });
  });

  it('carry a shared shape on the app port the same way', async () => {
    const { alice, bob } = await pair();
    const atBob = collect(bob, 'appMessage');
    const pin: AppMessage = {
      type: AppMessageType.SharedShape,
      id: 0x51a9e001,
      sender: ALICE,
      shape: SharedShapeKind.Pin,
      points: [{ lat: 46.358, lon: -94.2 }],
    };
    const h = alice.sendAppMessage(pin, { to: BOB });
    await tick(300);
    expect(atBob).toEqual([expect.objectContaining({ to: BOB, pkiEncrypted: true, message: pin })]);
    await expect(h.result).resolves.toMatchObject({ status: 'acked', by: BOB });
  });

  it('broadcasts are never public-key encrypted', async () => {
    const { air, alice } = await pair();
    alice.sendText('All quiet');
    await tick(300);
    expect(air.log.at(-1)?.pki).toBeUndefined();
  });

  it('fail at once, with the reason, when our radio has no key for the destination; a node-info swap fixes it', async () => {
    const { alice } = await pair({}, ({ aliceRadio }) => aliceRadio.knownNodes.delete(BOB));
    const naks = collect(alice, 'nak');
    expect(alice.hasPublicKey(BOB)).toBe(false);

    const h = sendDirect(alice, BOB);
    await tick(300);
    // QueueStatus carries the Routing error and reaches the phone before the Routing reply.
    await expect(h.result).resolves.toEqual({
      status: 'failed',
      code: Mesh.Routing_Error.PKI_SEND_FAIL_PUBLIC_KEY,
      reason: 'PKI_SEND_FAIL_PUBLIC_KEY',
      problem: 'peer-unknown',
    });
    expect(naks.map((n) => n.problem)).toEqual(['peer-unknown', 'peer-unknown']);

    expect(alice.requestNodeInfo(BOB)).toBeDefined();
    await tick(300);
    expect(alice.hasPublicKey(BOB)).toBe(true);

    const again = sendDirect(alice, BOB);
    await tick(TEXT_GAP);
    await expect(again.result).resolves.toMatchObject({ status: 'acked', by: BOB });
  });

  it('fail with the destination’s reason when it has no key for us; our radio then introduces itself', async () => {
    const { alice, bob } = await pair({}, ({ bobRadio }) => bobRadio.knownNodes.delete(ALICE));
    const atBob = collect(bob, 'text');

    const h = sendDirect(alice, BOB);
    await tick(300);
    await expect(h.result).resolves.toEqual({
      status: 'failed',
      code: Mesh.Routing_Error.PKI_UNKNOWN_PUBKEY,
      reason: 'PKI_UNKNOWN_PUBKEY',
      problem: 'peer-does-not-know-us',
    });
    expect(atBob).toEqual([]);
    // Alice's radio sent Bob its node info after the error, so the next try gets through.
    expect(bob.hasPublicKey(ALICE)).toBe(true);
    const again = sendDirect(alice, BOB, 'Second try');
    await tick(TEXT_GAP);
    await expect(again.result).resolves.toMatchObject({ status: 'acked', by: BOB });
    expect(atBob.map((t) => t.text)).toEqual(['Second try']);
  });

  it('fail as unreadable when the destination got new keys: radios keep the key they heard first', async () => {
    const { alice, bob } = await pair({}, ({ bobRadio }) =>
      bobRadio.regenerateKeys(fakePublicKey(0x5eed)),
    );
    const atBob = collect(bob, 'text');
    const h = sendDirect(alice, BOB);
    await tick(300);
    await expect(h.result).resolves.toMatchObject({
      status: 'failed',
      code: Mesh.Routing_Error.NO_CHANNEL,
      problem: 'unreadable',
    });
    expect(atBob).toEqual([]);

    // Bob's new node info does not replace the key Alice's radio (and phone) already hold.
    const old = alice.nodes.get(BOB)?.user?.publicKey;
    alice.sendNodeInfo({ to: BOB, wantResponse: true });
    await tick(300);
    expect(alice.nodes.get(BOB)?.user?.publicKey).toEqual(old);
    const again = sendDirect(alice, BOB);
    await tick(TEXT_GAP);
    await expect(again.result).resolves.toMatchObject({ status: 'failed', problem: 'unreadable' });
  });

  it('reach a radio on another key on the same slot, but its ack cannot come back: no answer', async () => {
    // Same primary name (same frequency slot), another key: the radios hear each other's
    // packets but can read only public-key ones (two radios set up with different club keys).
    const { alice, bob } = await pair({
      alice: { channels: [PARTY] },
      bob: { channels: [{ ...PARTY, psk: new Uint8Array(32).fill(9) }] },
    });
    const atBob = collect(bob, 'text');
    const h = sendDirect(alice, BOB);
    await tick(300);
    // Public-key encryption ignores channels, so Bob gets it ...
    expect(atBob).toEqual([
      expect.objectContaining({ isDirect: true, channel: 0, pkiEncrypted: true }),
    ]);
    // ... but answers on its own key, which Alice's radio cannot read.
    await expect(h.result).resolves.toEqual({
      status: 'failed',
      code: Mesh.Routing_Error.MAX_RETRANSMIT,
      reason: 'MAX_RETRANSMIT',
      problem: 'no-answer',
    });
  });

  it('a direct text from an older radio without keys is rejected by a 2.5+ radio', async () => {
    const { alice, bob } = await pair({ alice: { pki: false } });
    const atBob = collect(bob, 'text');
    const h = sendDirect(alice, BOB);
    await tick(300);
    expect(atBob).toEqual([]);
    await expect(h.result).resolves.toMatchObject({ status: 'failed', problem: 'unreadable' });
  });

  it('between two older radios a direct message uses the channel key, as before', async () => {
    const { alice, bob } = await pair({ alice: { pki: false }, bob: { pki: false } });
    const atBob = collect(bob, 'text');
    const h = sendDirect(alice, BOB);
    await tick(300);
    expect(atBob).toEqual([expect.objectContaining({ isDirect: true, channel: 0 })]);
    expect(atBob[0]).not.toHaveProperty('pkiEncrypted');
    await expect(h.result).resolves.toMatchObject({ status: 'acked', by: BOB });
  });
});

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
