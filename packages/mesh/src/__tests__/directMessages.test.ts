/**
 * Direct messages as stock firmware 2.5+ sends them: encrypted to the destination's public key
 * (FakeTransport models Router::perhapsEncode / perhapsDecode and ReliableRouter's replies).
 */

import { create } from '@bufbuild/protobuf';
import { Channel, Mesh } from '../protobufs';
import { TEST_PSK, fakePublicKey } from '../transports/FakeTransport';
import { collect, tick } from '../testing/fixtures';
import { AppMessageType, SharedShapeKind, type AppMessage } from '../codec/appPort';

import { fakeTimers } from '../testing/timers';

import { TEXT_GAP, sendDirect } from '../testing/directMessageFixtures';
import { ALICE, BOB, pair } from '../testing/meshClientFixtures';

fakeTimers();

const PARTY = create(Channel.ChannelSettingsSchema, { name: 'Party', psk: TEST_PSK });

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
});

describe('direct messages on firmware 2.5+ (public-key encrypted)', () => {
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
});

describe('direct messages on firmware 2.5+ (public-key encrypted)', () => {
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
});

describe('direct messages on firmware 2.5+ (public-key encrypted)', () => {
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
