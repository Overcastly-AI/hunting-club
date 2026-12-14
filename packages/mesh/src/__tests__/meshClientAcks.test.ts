// MeshClient: acks, naks and pacing of the send queue.

import { Mesh, Portnums } from '../protobufs';
import { TEXT_SPACING_MARGIN_MS } from '../MeshClient';
import { FIRMWARE_TEXT_RATE_LIMIT_MS } from '../firmware';
import { collect, connectedClient as connected, tick } from '../testing/fixtures';
import { AppMessageType, HUNTCLUB_PORT } from '../codec/appPort';

import { fakeTimers } from '../testing/timers';

import { ALICE, BOB } from '../testing/meshClientFixtures';

fakeTimers();

describe('acks and the send queue', () => {
  it('matches acks and naks by request_id, including unknown ids', async () => {
    // Texts here are just packets: no text spacing (tested on its own below).
    const { radio, client } = await connected(
      { nodeNum: ALICE, ackMode: 'none', textRateLimitMs: 0 },
      { textSpacingMs: 0 },
    );
    const acks = collect(client, 'ack');
    const naks = collect(client, 'nak');
    const a = client.sendText('a');
    const b = client.sendText('b');
    await tick(500);
    radio.injectRouting(b.id, Mesh.Routing_Error.NONE, BOB);
    radio.injectRouting(a.id, Mesh.Routing_Error.DUTY_CYCLE_LIMIT);
    radio.injectRouting(0x5555, Mesh.Routing_Error.NONE);
    await tick();
    await expect(a.result).resolves.toEqual({
      status: 'failed',
      code: Mesh.Routing_Error.DUTY_CYCLE_LIMIT,
      reason: 'DUTY_CYCLE_LIMIT',
      problem: 'busy',
    });
    await expect(b.result).resolves.toEqual({ status: 'acked', by: BOB, implicit: false });
    expect(acks).toEqual([
      { packetId: b.id, by: BOB, implicit: false },
      { packetId: 0x5555, by: ALICE, implicit: true },
    ]);
    expect(naks).toEqual([
      {
        packetId: a.id,
        code: Mesh.Routing_Error.DUTY_CYCLE_LIMIT,
        reason: 'DUTY_CYCLE_LIMIT',
        problem: 'busy',
        by: ALICE,
      },
    ]);
  });

  it('a second ack for the same packet is harmless', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    const h = client.sendText('x');
    await tick(300);
    await expect(h.result).resolves.toMatchObject({ status: 'acked' });
    radio.injectRouting(h.id, Mesh.Routing_Error.NONE, BOB);
    await tick();
    await expect(h.result).resolves.toMatchObject({ status: 'acked', by: ALICE });
  });
});

describe('acks and the send queue', () => {
  it('times out when no ack arrives', async () => {
    const { client } = await connected(
      { nodeNum: ALICE, ackMode: 'none' },
      { ackTimeoutMs: 10_000 },
    );
    const h = client.sendText('anyone?');
    let settled = false;
    void h.result.then(() => (settled = true));
    await tick(9_000);
    expect(settled).toBe(false);
    await tick(2_000);
    await expect(h.result).resolves.toEqual({ status: 'timeout' });
  });

  it('resolves as sent when no ack was requested', async () => {
    const { client } = await connected({ nodeNum: ALICE });
    const h = client.sendText('fyi', { wantAck: false });
    await tick(10);
    await expect(h.result).resolves.toEqual({ status: 'sent' });
  });

  it('assumes accepted if the radio sends no QueueStatus (older firmware)', async () => {
    const { client } = await connected(
      { nodeNum: ALICE, sendQueueStatus: false },
      { queueStatusTimeoutMs: 1000 },
    );
    const h = client.sendText('x', { wantAck: false });
    let done = false;
    void h.result.then(() => (done = true));
    await tick(900);
    expect(done).toBe(false);
    await tick(200);
    await expect(h.result).resolves.toEqual({ status: 'sent' });
  });
});

describe('acks and the send queue', () => {
  it('paces writes about 200 ms apart', async () => {
    const { radio, client } = await connected(
      { nodeNum: ALICE, textRateLimitMs: 0 },
      { textSpacingMs: 0 },
    );
    const writeTimes: number[] = [];
    const orig = radio.write.bind(radio);
    radio.write = (b) => {
      writeTimes.push(Date.now());
      return orig(b);
    };
    for (let i = 0; i < 5; i++) client.sendText(`m${i}`);
    await tick(2000);
    expect(writeTimes).toHaveLength(5);
    for (let i = 1; i < writeTimes.length; i++)
      expect(writeTimes[i]! - writeTimes[i - 1]!).toBeGreaterThanOrEqual(200);
  });
});

describe('acks and the send queue', () => {
  describe("the firmware's text rate limit", () => {
    it('a text sent too soon after another is dropped by the radio (what the client avoids)', async () => {
      const { radio, client } = await connected({ nodeNum: ALICE }, { textSpacingMs: 0 });
      const first = client.sendText('one');
      const second = client.sendText('two');
      await tick(1000);
      await expect(first.result).resolves.toMatchObject({ status: 'acked' });
      await expect(second.result).resolves.toEqual({
        status: 'failed',
        code: Mesh.Routing_Error.RATE_LIMIT_EXCEEDED,
        reason: 'RATE_LIMIT_EXCEEDED',
        problem: 'busy',
      });
      expect(radio.rateLimited).toEqual([second.id]);
    });

    it('spaces texts so the radio keeps every one', async () => {
      const { radio, client } = await connected({ nodeNum: ALICE });
      const writeTimes: number[] = [];
      const orig = radio.write.bind(radio);
      radio.write = (b) => {
        writeTimes.push(Date.now());
        return orig(b);
      };
      const handles = ['Seeing deer', 'Coming to you', 'Done'].map((t) => client.sendText(t));
      await tick(3 * (FIRMWARE_TEXT_RATE_LIMIT_MS + TEXT_SPACING_MARGIN_MS));
      const results = await Promise.all(handles.map((h) => h.result));
      expect(results.map((r) => r.status)).toEqual(['acked', 'acked', 'acked']);
      expect(radio.rateLimited).toEqual([]);
      for (let i = 1; i < writeTimes.length; i++) {
        expect(writeTimes[i]! - writeTimes[i - 1]!).toBeGreaterThanOrEqual(
          FIRMWARE_TEXT_RATE_LIMIT_MS + TEXT_SPACING_MARGIN_MS,
        );
      }
    });
  });
});

describe('acks and the send queue', () => {
  describe("the firmware's text rate limit", () => {
    it('lets other packets go ahead of a text that is waiting', async () => {
      const { radio, client } = await connected({ nodeNum: ALICE });
      client.sendText('first');
      client.sendText('second');
      const app = client.sendAppMessage({ type: AppMessageType.HelpRequest, id: 7, sender: ALICE });
      await tick(1000);
      const ports = radio.sentPackets().map((p) => (p.payloadVariant.value as Mesh.Data).portnum);
      expect(ports).toEqual([Portnums.PortNum.TEXT_MESSAGE_APP, HUNTCLUB_PORT]);
      await expect(app.result).resolves.toMatchObject({ status: 'acked' });
      await tick(FIRMWARE_TEXT_RATE_LIMIT_MS);
      expect(radio.sentPackets()).toHaveLength(3);
    });
  });

  it('respects the radio TX queue reported by QueueStatus', async () => {
    const { radio, client } = await connected(
      { nodeNum: ALICE, queueSize: 2, drainTxQueue: false, ackMode: 'none', textRateLimitMs: 0 },
      { pacingMs: 0, textSpacingMs: 0 },
    );
    const statuses = collect(client, 'queueStatus');
    const handles = Array.from({ length: 5 }, (_, i) =>
      client.sendText(`m${i}`, { wantAck: false }),
    );
    await tick(1000);
    const packetsWritten = () => radio.sentPackets().length;
    expect(packetsWritten()).toBe(2);
    expect(client.pendingCount).toBe(3);
    expect(statuses.at(-1)?.free).toBe(0);

    radio.drainQueue();
    await tick(1000);
    expect(packetsWritten()).toBe(4);
    radio.drainQueue();
    await tick(1000);
    expect(packetsWritten()).toBe(5);
    const results = await Promise.all(handles.map((h) => h.result));
    expect(results.every((r) => r.status === 'sent')).toBe(true);
  });
});
