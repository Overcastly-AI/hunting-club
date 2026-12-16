// MeshClient's send queue across link drops, close(), heartbeats and logging.

import { Mesh } from '../protobufs';
import { WRITE_RETRY } from '../MeshClient';
import { backoffDelay } from '../runtime';
import { FakeRadio, QUEUE_FULL_RES, TEST_PSK } from '../transports/FakeTransport';
import {
  collect,
  connectedClient as connected,
  connectedMesh,
  createClient as makeClient,
  failNextWrites,
  tick,
} from '../testing/fixtures';
import { AppMessageType } from '../codec/appPort';
import { base64UrlEncode } from '@huntclub/shared';

import { fakeTimers } from '../testing/timers';

import { ALICE, BOB } from '../testing/meshClientFixtures';

fakeTimers();

describe('acks and the send queue', () => {
  it('probes again if the radio reports a full queue and then goes quiet', async () => {
    const { radio, client } = await connected(
      { nodeNum: ALICE, queueSize: 1, drainTxQueue: false, ackMode: 'none' },
      { pacingMs: 0, queueFullProbeMs: 10_000 },
    );
    const packetsWritten = () => radio.sentPackets().length;
    client.sendText('a', { wantAck: false });
    const b = client.sendText('b', { wantAck: false });
    await tick(5_000);
    expect(packetsWritten()).toBe(1);
    // The radio drained silently (no QueueStatus).
    (radio as unknown as { txInFlight: number }).txInFlight = 0;
    await tick(5_000);
    expect(packetsWritten()).toBe(2);
    await expect(b.result).resolves.toEqual({ status: 'sent' });
  });

  it('fails a packet the radio rejects in QueueStatus', async () => {
    const { client } = await connected({ nodeNum: ALICE, queueStatusRes: QUEUE_FULL_RES });
    const naks = collect(client, 'nak');
    const h = client.sendText('x');
    await tick(10);
    await expect(h.result).resolves.toEqual({
      status: 'failed',
      code: QUEUE_FULL_RES,
      reason: `QUEUE_${QUEUE_FULL_RES}`,
      problem: 'busy',
    });
    expect(naks).toHaveLength(1);
  });

  it('holds sends while disconnected and sends them after the next handshake', async () => {
    const radio = new FakeRadio({ nodeNum: ALICE });
    const client = makeClient(radio);
    const h = client.sendText('queued offline');
    await tick(1000);
    expect(radio.writes).toHaveLength(0);
    await client.connect();
    await tick(500);
    const kinds = radio.writes.map((w) => w.payloadVariant.case);
    expect(kinds).toEqual(['wantConfigId', 'packet']);
    await expect(h.result).resolves.toMatchObject({ status: 'acked' });
  });
});

describe('acks and the send queue', () => {
  it('re-queues a packet whose write failed and sends it after reconnect', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    failNextWrites(radio, 1, { dropLink: true });
    const h = client.sendText('retry me');
    await tick(10);
    expect(client.pendingCount).toBe(1);
    radio.restoreLink();
    await tick(500);
    expect(client.pendingCount).toBe(0);
    await expect(h.result).resolves.toMatchObject({ status: 'acked' });
  });

  it('a write the link fails while it stays up goes again by itself, with no other traffic', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    failNextWrites(radio);
    const h = client.sendAppMessage({ type: AppMessageType.HelpRequest, id: 7, sender: ALICE });
    await tick(10);
    expect(radio.sentPackets()).toHaveLength(0);
    expect(client.pendingCount).toBe(1);
    await tick(WRITE_RETRY.initialMs);
    expect(radio.sentPackets()).toHaveLength(1);
    expect(client.pendingCount).toBe(0);
    await expect(h.result).resolves.toMatchObject({ status: 'acked' });
  });

  it('backs off while writes keep failing, and starts over once one goes through', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    failNextWrites(radio, 3);
    const first = client.sendAppMessage({ type: AppMessageType.HelpRequest, id: 7, sender: ALICE });
    // Tries at 0, 1 s and 3 s fail; the fourth, 4 s later, goes through.
    const delays = [1, 2, 3].map((n) => backoffDelay(n, WRITE_RETRY));
    await tick(delays[0]! + delays[1]! + delays[2]! - 10);
    expect(radio.sentPackets()).toHaveLength(0);
    await tick(20);
    expect(radio.sentPackets()).toHaveLength(1);
    await expect(first.result).resolves.toMatchObject({ status: 'acked' });
    await tick(1_000); // past the pacing gap
    // A later failure waits the first delay again, not the longer one.
    failNextWrites(radio);
    client.sendAppMessage({ type: AppMessageType.HelpRequest, id: 8, sender: ALICE });
    await tick(WRITE_RETRY.initialMs + 10);
    expect(radio.sentPackets()).toHaveLength(2);
  });
});

describe('acks and the send queue', () => {
  it('a packet still being written when the link drops is not reported sent: it goes after reconnect', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    failNextWrites(radio, 1, { dropLink: true });
    let result: unknown;
    const h = client.sendText('x', { wantAck: false });
    void h.result.then((r) => (result = r));
    await tick(10);
    expect(result).toBeUndefined();
    expect(client.pendingCount).toBe(1);
    radio.restoreLink();
    await tick(500);
    expect(result).toEqual({ status: 'sent' });
    expect(radio.sentPackets()).toHaveLength(1);
  });

  it('one the link wrote before it dropped counts as sent, and is never written again', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE, sendQueueStatus: false });
    const write = radio.write.bind(radio);
    radio.write = async (b) => {
      await write(b);
      radio.dropLink();
    };
    const h = client.sendText('x', { wantAck: false });
    await tick(10);
    await expect(h.result).resolves.toEqual({ status: 'sent' });
    radio.write = write;
    radio.restoreLink();
    await tick(10_000);
    expect(radio.sentPackets()).toHaveLength(1);
  });

  it('a packet cut off mid-write and then closed is cancelled, never reported sent', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    failNextWrites(radio, 1, { dropLink: true });
    const h = client.sendText('x', { wantAck: false });
    await tick(10);
    await client.close();
    await expect(h.result).resolves.toEqual({ status: 'cancelled' });
  });
});

describe('acks and the send queue', () => {
  it('keeps waiting for an ack across a link drop', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE, ackMode: 'none' });
    const h = client.sendText('x');
    await tick(300);
    radio.dropLink();
    radio.restoreLink();
    await tick(300);
    radio.injectRouting(h.id, Mesh.Routing_Error.NONE);
    await tick();
    await expect(h.result).resolves.toMatchObject({ status: 'acked' });
  });

  it('close() sends disconnect and cancels pending sends', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE, ackMode: 'none' });
    const inFlight = client.sendText('in flight');
    await tick(300);
    const queued = client.sendText('queued');
    await client.close();
    await expect(inFlight.result).resolves.toEqual({ status: 'cancelled' });
    await expect(queued.result).resolves.toEqual({ status: 'cancelled' });
    expect(radio.writes.at(-1)?.payloadVariant.case).toBe('disconnect');
    expect(client.state).toBe('disconnected');
  });

  it('uses unique random packet ids and honours channel / hop options', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    const ids = new Set<number>();
    for (let i = 0; i < 20; i++)
      ids.add(client.sendText('x', { wantAck: false, channel: 0, hopLimit: 2 }).id);
    await tick(10_000);
    expect(ids.size).toBe(20);
    const p = radio.writes.find((w) => w.payloadVariant.case === 'packet')!.payloadVariant
      .value as Mesh.MeshPacket;
    expect(p.hopLimit).toBe(2);
  });

  it('sends a heartbeat outside the queue', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    await client.heartbeat();
    expect(radio.writes.at(-1)?.payloadVariant.case).toBe('heartbeat');
  });
});

// Safety audit (2026-12-16): an Ask for a Hand counted a copy as sent while it sat on the phone.
describe('written: whether a packet left the phone', () => {
  /** Follows `written` without awaiting it (undefined until it settles). */
  const follow = (written: Promise<boolean>) => {
    const seen: { written?: boolean } = {};
    void written.then((w) => (seen.written = w));
    return seen;
  };

  it('settles true once the link takes it, and never for one queued while the link is down', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    failNextWrites(radio, 1, { dropLink: true });
    const h = client.sendText('x', { wantAck: false });
    const seen = follow(h.written);
    await tick(10_000);
    expect(seen.written).toBeUndefined();
    radio.restoreLink();
    await tick(500);
    expect(seen.written).toBe(true);
  });

  it('settles false for one cancelled before it was written', async () => {
    const radio = new FakeRadio({ nodeNum: ALICE });
    const client = makeClient(radio);
    const h = client.sendText('queued offline');
    await client.close();
    await expect(h.written).resolves.toBe(false);
  });

  it('withdraw() takes back a packet still on the phone: never written, settled cancelled', async () => {
    const radio = new FakeRadio({ nodeNum: ALICE });
    const client = makeClient(radio);
    const h = client.sendText('changed my mind', { wantAck: false });
    expect(client.withdraw(h.id)).toBe(true);
    await expect(h.result).resolves.toEqual({ status: 'cancelled' });
    await expect(h.written).resolves.toBe(false);
    await client.connect();
    await tick(500);
    expect(radio.sentPackets()).toHaveLength(0);
  });

  it('withdraw() leaves a packet that went (or one it never queued)', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    const h = client.sendText('gone', { wantAck: false });
    await tick(500);
    expect(client.withdraw(h.id)).toBe(false);
    expect(client.withdraw(12345)).toBe(false);
    await expect(h.written).resolves.toBe(true);
    expect(radio.sentPackets()).toHaveLength(1);
  });
});

describe('logging', () => {
  it('never logs message bodies or channel keys', async () => {
    const lines: string[] = [];
    const log = (event: string, details?: object) =>
      lines.push(event + JSON.stringify(details ?? {}));
    const {
      clients: [alice],
    } = await connectedMesh([{ nodeNum: ALICE }, { nodeNum: BOB }], { client: { log } });
    alice.sendText('SECRET-TEXT-BODY');
    alice.sendAppMessage({
      type: AppMessageType.HelpRequest,
      id: 5,
      sender: ALICE,
      note: 'SECRET-NOTE',
    });
    await tick(1000);
    const all = lines.join('\n');
    expect(lines.length).toBeGreaterThan(5);
    expect(all).not.toContain('SECRET');
    const keyHex = [...TEST_PSK].map((b) => b.toString(16).padStart(2, '0')).join('');
    expect(all).not.toContain(keyHex);
    expect(all).not.toContain(base64UrlEncode(TEST_PSK).slice(0, 20));
  });
});
