/**
 * The meshtasticd --sim tests that need two nodes (sim.test.ts's "two nodes"): each reports and
 * passes when only one node is up.
 */
import type { MeshClient } from '../MeshClient';
import { AppMessageType, CheckInMode, SharedShapeKind, type AppMessage } from '../codec/appPort';
import type { ChannelSet } from '../codec/channelUrl';
import { planFromChannelSet } from '../provisioning';
import { SIM_IS_FAKE, nextEvent, report, sleep, withTimeout } from './sim';
import { checkOutAt, dedupProbe, positionProbe, reportClients, textOnce } from './simSteps';

/** The suite's connected clients (A and B), and the party channel they were provisioned with. */
export interface SimClients {
  a(): MeshClient;
  b(): MeshClient;
  clients(): MeshClient[];
  party: ChannelSet;
}

/** An `it` that only reports, and passes, with one node. */
const maybeFor = (sim: SimClients) => (name: string, fn: () => Promise<void>) =>
  it(name, async () => {
    if (sim.clients().length < 2) {
      report(`skipped (one node): ${name}`);
      return;
    }
    await fn();
  });

export function twoNodeTests(sim: SimClients): void {
  messagingTests(sim);
  directMessageTests(sim);
  zoneOnlyTests(sim);
  receiptTests(sim);
  dedupTests(sim);
}

function messagingTests(sim: SimClients): void {
  const { a, b } = sim;
  maybeFor(sim)('text both ways', async () => {
    const toB = nextEvent<{ text: string; from: number }>(
      (cb) => b().on('text', cb),
      (t) => t.text === 'ping from A',
      90_000,
      'text A→B',
    );
    a().sendText('ping from A');
    const got = await toB;
    expect(got.from).toBe(a().myNodeNum);
    const toA = nextEvent<{ text: string }>(
      (cb) => a().on('text', cb),
      (t) => t.text === 'pong from B',
      90_000,
      'text B→A',
    );
    b().sendText('pong from B');
    await toA;
    report('text both ways ok');
  });
}

function directMessageTests(sim: SimClients): void {
  const { a, b } = sim;
  maybeFor(sim)(
    'direct messages: settle on the destination’s ack, or fail with a named problem',
    async () => {
      const to = b().myNodeNum;
      // Firmware 2.5+ only sends a direct message to a node whose public key it holds.
      report(
        `direct: A holds B's key ${a().hasPublicKey(to)}, B holds A's key ${b().hasPublicKey(a().myNodeNum)}`,
      );
      const received: string[] = [];
      const offs = [
        b().on('text', (t) => {
          if (t.isDirect) received.push(`text pki=${t.pkiEncrypted === true} ch=${t.channel}`);
        }),
        b().on('appMessage', (e) => {
          if (e.to === to) received.push(`app pki=${e.pkiEncrypted === true} ch=${e.channel}`);
        }),
      ];
      try {
        const shape: AppMessage = {
          type: AppMessageType.SharedShape,
          id: 0x5a9e0001,
          sender: a().myNodeNum,
          shape: SharedShapeKind.Pin,
          points: [{ lat: 46.0001, lon: -94.0001 }],
        };
        const sends = [
          ['app', a().sendAppMessage(shape, { to, wantAck: true })],
          ['text', a().sendText('direct from A', { to, wantAck: true })],
        ] as const;
        for (const [kind, handle] of sends) {
          const result = await withTimeout(handle.result, 150_000, `direct ${kind} result`);
          report(`direct ${kind}: ${JSON.stringify(result)}`);
          if (result.status === 'acked') expect(result.by).toBe(to);
          else expect(['failed', 'timeout']).toContain(result.status);
        }
        await sleep(SIM_IS_FAKE ? 1_000 : 10_000);
        report(`direct: B got ${received.length ? received.join(', ') : 'nothing'}`);
      } finally {
        offs.forEach((off) => off());
      }
    },
  );
}

function zoneOnlyTests(sim: SimClients): void {
  const { a, b } = sim;
  maybeFor(sim)(
    'zone only: no POSITION_APP leaves a radio at precision 0, not even in reply to a request',
    async () => {
      const settle = SIM_IS_FAKE ? 1_000 : 30_000;
      const { positions, off, sendOwnFix, askForPosition } = positionProbe(a(), b());
      try {
        // Zone only while checked in: position_precision 0 on every channel (a lone set_channel).
        const zoneOnly = await withTimeout(
          a().provision({ ...planFromChannelSet(sim.party), sharingLocation: false }),
          150_000,
          'zone-only provisioning',
        );
        report(`zone only: wrote ${JSON.stringify(zoneOnly.written)}`);
        expect(zoneOnly.failed).toBeFalsy();
        expect(a().channels.get(0)?.settings?.moduleSettings?.positionPrecision ?? 0).toBe(0);
        sendOwnFix();
        askForPosition();
        await sleep(settle);
        report(`zone only: B heard ${positions.length} positions from A: ${positions.join(' ')}`);
        expect(positions).toEqual([]);

        // Show my exact location (or an open Ask for a Hand): precision 32 on the hunt channel.
        await withTimeout(
          a().provision({ ...planFromChannelSet(sim.party), sharingLocation: true }),
          150_000,
          'exact provisioning',
        );
        askForPosition();
        await sleep(settle);
        report(`exact: B heard ${positions.length} positions from A after a request`);
        // Real firmware answers only with a fix of its own; the fake radio has the phone's.
        if (SIM_IS_FAKE) expect(positions.length).toBeGreaterThan(0);
      } finally {
        off();
      }
    },
  );
}

function receiptTests(sim: SimClients): void {
  const { a, b } = sim;
  maybeFor(sim)('CheckIn + Receipt on the app port', async () => {
    const checkInId = 0x0c0ffee0;
    const off = b().on('appMessage', ({ message }) => {
      if (message.type === AppMessageType.CheckIn) {
        b().sendAppMessage(
          {
            type: AppMessageType.Receipt,
            id: 0x0dec0de0,
            sender: b().myNodeNum,
            ackedId: message.id,
          },
          { wantAck: false },
        );
      }
    });
    const receipt = nextEvent<{ message: AppMessage }>(
      (cb) => a().on('appMessage', cb),
      (e) => e.message.type === AppMessageType.Receipt,
      90_000,
      'Receipt at A',
    );
    a().sendAppMessage({
      type: AppMessageType.CheckIn,
      id: checkInId,
      sender: a().myNodeNum,
      mode: CheckInMode.Moving,
    });
    const r = await receipt;
    off();
    expect(r.message).toMatchObject({
      type: AppMessageType.Receipt,
      ackedId: checkInId,
      sender: b().myNodeNum,
    });
    report('CheckIn + Receipt ok');
  });
}

function dedupTests(sim: SimClients): void {
  const { a, b } = sim;
  maybeFor(sim)(
    'de-duplication: one event per message, and a retried app message is a repeat',
    async () => {
      const settle = SIM_IS_FAKE ? 1_000 : 20_000;
      const { texts, apps, repeats, packets: heard, offs } = dedupProbe(b());
      try {
        // A text: wait for it, then make sure no second copy follows.
        const textSend = await textOnce(a(), b(), settle);
        report(
          `dedup text: send result ${JSON.stringify(await textSend.result)}, copies seen ${texts.length}`,
        );
        expect(texts.filter((t) => t === 'only once')).toHaveLength(1);

        // The same app message id twice under two packets (a sender retry).
        const id = 0x0fed0001;
        await checkOutAt(a(), b(), id, 'appMessage', 'dedup app message at B');
        await checkOutAt(a(), b(), id, 'appMessageRepeat', 'retried app message at B');
        await sleep(settle);
        expect(apps.filter((x) => x === id)).toHaveLength(1);
        expect(repeats.filter((x) => x === id)).toHaveLength(1);
        report('de-duplication ok (text once; app message once plus one repeat)');
      } finally {
        offs.forEach((off) => off());
        report(`dedup: B heard ${heard.length} packets: ${heard.join(' ')}`);
        reportClients(sim.clients());
      }
    },
  );
}
