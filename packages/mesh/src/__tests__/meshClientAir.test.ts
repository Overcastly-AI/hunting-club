// MeshClient: two radios over the air (texts, duplicates, channels and app messages).

import { create } from '@bufbuild/protobuf';
import { Channel, Mesh } from '../protobufs';
import { TEST_PSK } from '../transports/FakeTransport';
import { collect, connectedMesh, tick } from '../testing/fixtures';
import { BROADCAST_ADDR } from '../codec/radio';
import {
  AppMessageType,
  CheckInMode,
  HARVEST_SEX_CODES,
  HelpAnswer,
  LOCATION_SHARE_CODES,
  SharedShapeKind,
  type AppMessage,
} from '../codec/appPort';

import { fakeTimers } from '../testing/timers';

import { ALICE, BOB, CAROL, pair } from '../testing/meshClientFixtures';

fakeTimers();

const sentTwice: AppMessage[] = [
  {
    type: AppMessageType.HelpRequest,
    id: 0xbeef,
    sender: ALICE,
    time: 1_764_150_000,
    mode: CheckInMode.Spot,
    pin: { lat: 44.5, lon: -93.25 },
  },
  {
    type: AppMessageType.HelpReply,
    id: 0xbeef,
    sender: ALICE,
    time: 1_764_150_000,
    subject: BOB,
    ackedId: 0xcafe,
    answer: HelpAnswer.Coming,
  },
  { type: AppMessageType.HelpEnded, id: 0xbeef, sender: ALICE, ackedId: 0xcafe },
  // Zone only (Milestone 17): a zone-only CheckIn and a ZonePresence.
  {
    type: AppMessageType.CheckIn,
    id: 0xbeef,
    sender: ALICE,
    time: 1_764_150_000,
    mode: CheckInMode.Moving,
    propertyId: 2,
    zoneId: 7,
    share: LOCATION_SHARE_CODES.zone,
  },
  {
    type: AppMessageType.ZonePresence,
    id: 0xbeef,
    sender: ALICE,
    time: 1_764_150_000,
    propertyId: 2,
    zoneId: 7,
  },
  {
    type: AppMessageType.StandListVersion,
    id: 0xbeef,
    sender: ALICE,
    version: 1_764_150_000,
    policy: LOCATION_SHARE_CODES.zone,
  },
  { type: AppMessageType.CheckOut, id: 0xbeef, sender: ALICE, time: 1_764_150_000, checkInId: 7 },
  { type: AppMessageType.Receipt, id: 0xbeef, sender: ALICE, ackedId: 0xcafe },
  {
    type: AppMessageType.HarvestShare,
    id: 0xbeef,
    sender: ALICE,
    time: 1_764_150_000,
    species: 'Deer',
    sex: HARVEST_SEX_CODES.male,
    mode: CheckInMode.Spot,
    pin: { lat: 44.5, lon: -93.25 },
    note: '8 point',
  },
  {
    type: AppMessageType.OverdueAlert,
    id: 0xbeef,
    sender: ALICE,
    time: 1_764_150_000,
    subject: BOB,
    checkInId: 7,
    mode: CheckInMode.Moving,
    propertyId: 2,
    zoneId: 7,
  },
];

describe('two radios over the air', () => {
  it('texts both ways on the primary channel', async () => {
    const { alice, bob } = await pair();
    const atBob = collect(bob, 'text');
    const atAlice = collect(alice, 'text');

    const h1 = alice.sendText('Buck moving toward the creek');
    await tick(500);
    const h2 = bob.sendText('Copy, watching it');
    await tick(500);

    expect(atBob).toEqual([
      expect.objectContaining({
        from: ALICE,
        to: BROADCAST_ADDR,
        channel: 0,
        text: 'Buck moving toward the creek',
        isDirect: false,
        packetId: h1.id,
      }),
    ]);
    expect(atAlice).toEqual([
      expect.objectContaining({ from: BOB, text: 'Copy, watching it', packetId: h2.id }),
    ]);
    await expect(h1.result).resolves.toEqual({ status: 'acked', by: ALICE, implicit: true });
    await expect(h2.result).resolves.toEqual({ status: 'acked', by: BOB, implicit: true });
    expect(bob.nodes.get(ALICE)?.lastHeard).toBeGreaterThan(0);
  });

  it('sends a direct text and gets a real ack from the destination', async () => {
    const { alice, bob } = await pair();
    const atBob = collect(bob, 'text');
    const acks = collect(alice, 'ack');
    const h = alice.sendText('Need a hand dragging', { to: BOB });
    await tick(300);
    expect(atBob[0]).toMatchObject({ isDirect: true, to: BOB });
    await expect(h.result).resolves.toEqual({ status: 'acked', by: BOB, implicit: false });
    expect(acks).toEqual([{ packetId: h.id, by: BOB, implicit: false }]);
  });
});

describe('two radios over the air', () => {
  it('drops duplicate rebroadcasts of the same packet', async () => {
    const { air, alice, bob } = await pair({ air: { duplicates: 3 } });
    const atBob = collect(bob, 'text');
    alice.sendText('one');
    await tick(300);
    expect(atBob).toHaveLength(1);

    // A late relay copy, minutes later.
    await tick(5 * 60_000);
    air.rebroadcast(air.log.length - 1, 2);
    await tick();
    expect(atBob).toHaveLength(1);

    // A new packet with the same text is not a duplicate.
    alice.sendText('one');
    await tick(300);
    expect(atBob).toHaveLength(2);
  });

  it('does not replay packets after a reconnect', async () => {
    const { bobRadio, alice, bob } = await pair();
    const atBob = collect(bob, 'text');
    const h = alice.sendText('before drop');
    await tick(300);
    bobRadio.dropLink();
    bobRadio.restoreLink();
    // Radio replays a cached copy of the same packet after the new config dump.
    bobRadio.injectText(ALICE, 'before drop', { id: h.id });
    await tick();
    expect(bob.state).toBe('ready');
    expect(atBob).toHaveLength(1);
  });

  it('delivers packets heard while the phone was away after the next handshake', async () => {
    const { bobRadio, alice, bob } = await pair();
    const atBob = collect(bob, 'text');
    bobRadio.dropLink();
    alice.sendText('while you were out');
    await tick(300);
    expect(atBob).toHaveLength(0);
    bobRadio.restoreLink();
    await tick();
    expect(atBob.map((t) => t.text)).toEqual(['while you were out']);
  });
});

describe('two radios over the air', () => {
  it('only radios on the same channel (name + key) hear each other', async () => {
    const otherKey = TEST_PSK.map((b) => b ^ 0xff);
    const {
      clients: [alice, carol],
    } = await connectedMesh([
      { nodeNum: ALICE },
      {
        nodeNum: CAROL,
        channels: [create(Channel.ChannelSettingsSchema, { name: 'Test', psk: otherKey })],
      },
    ]);
    const atCarol = collect(carol, 'text');
    const h = alice.sendText('private');
    await tick(300);
    expect(atCarol).toHaveLength(0);
    // No one could relay it: the radio reports a failure.
    await expect(h.result).resolves.toMatchObject({
      status: 'failed',
      code: Mesh.Routing_Error.MAX_RETRANSMIT,
      reason: 'MAX_RETRANSMIT',
    });
  });

  it('the re-send test covers every broadcast app message type', () => {
    // SharedShape goes to one node: its own test below.
    const broadcast = Object.values(AppMessageType).filter(
      (t): t is AppMessageType => typeof t === 'number' && t !== AppMessageType.SharedShape,
    );
    expect(new Set(sentTwice.map((m) => m.type))).toEqual(new Set(broadcast));
  });
});

describe('two radios over the air', () => {
  it.each(sentTwice.map((m) => [AppMessageType[m.type], m] as const))(
    'carries a %s and de-duplicates a re-send by message id',
    async (_name, message) => {
      const { alice, bob } = await pair({ air: { duplicates: 1 } });
      const atBob = collect(bob, 'appMessage');
      const repeats = collect(bob, 'appMessageRepeat');
      const first = alice.sendAppMessage(message);
      await tick(300);
      // A retry: same message id, new packet id.
      const retry = alice.sendAppMessage(message);
      await tick(300);

      expect(first.id).not.toBe(retry.id);
      expect(atBob).toHaveLength(1);
      expect(atBob[0]!.message).toEqual(message);
      expect(atBob[0]!.from).toBe(ALICE);
      expect(repeats).toHaveLength(1);
      expect(repeats[0]!.packetId).toBe(retry.id);
    },
  );

  it('sends a shared shape to one node, like a direct text, and de-duplicates a re-send', async () => {
    const { alice, bob } = await pair({ air: { duplicates: 1 } });
    const atBob = collect(bob, 'appMessage');
    const repeats = collect(bob, 'appMessageRepeat');
    const pin: AppMessage = {
      type: AppMessageType.SharedShape,
      id: 0xfeed,
      sender: ALICE,
      time: 1_764_150_000,
      shape: SharedShapeKind.Pin,
      label: 'Blood trail',
      points: [{ lat: 46.35812, lon: -94.20031 }],
    };
    const first = alice.sendAppMessage(pin, { to: BOB });
    await tick(300);
    alice.sendAppMessage(pin, { to: BOB });
    await tick(300);
    expect(atBob).toHaveLength(1);
    expect(atBob[0]).toMatchObject({ from: ALICE, to: BOB, message: pin });
    expect(repeats).toHaveLength(1);
    await expect(first.result).resolves.toEqual({ status: 'acked', by: BOB, implicit: false });
  });
});
