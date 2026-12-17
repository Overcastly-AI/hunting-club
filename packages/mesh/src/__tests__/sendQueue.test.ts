// SendQueue on its own: pacing, the radio's TX queue, write failures and settings transactions.

import { Mesh } from '../protobufs';
import { PORT } from '../codec/ports';
import { sendTiming } from '../meshClientContext';
import { SendQueue } from '../sendQueue';
import { outgoing, settledResult, testContext } from '../testing/collaboratorFixtures';
import { NODES, tick } from '../testing/fixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

const TIMING = sendTiming({
  transport: undefined as never,
  pacingMs: 200,
  textSpacingMs: 2_000,
  queueFullProbeMs: 30_000,
  queueStatusTimeoutMs: 5_000,
  writeRetry: { initialMs: 1_000, factor: 2, maxMs: 8_000 },
});

function setup() {
  const context = testContext();
  const link = { ready: true, up: true };
  const settings = {
    openTxn: undefined as number | undefined,
    isRebootPending: false,
    writing: jest.fn(),
    commitFailed: jest.fn(),
    ended: jest.fn(),
  };
  const transport = {
    failNext: 0,
    write: jest.fn(async (_bytes: Uint8Array) => {
      if (transport.failNext === 0) return;
      transport.failNext--;
      throw new Error('write failed');
    }),
  };
  const queue = new SendQueue({
    ...context,
    transport,
    timing: TIMING,
    canWrite: () => link.ready && link.up,
    isLinkUp: () => link.up,
    myNodeNum: () => NODES.alice,
    settings,
  });
  return { context, link, settings, transport, queue };
}

const queueStatus = (meshPacketId: number, free: number) =>
  ({ res: 0, free, maxlen: 16, meshPacketId }) as Mesh.QueueStatus;

describe('SendQueue: pacing', () => {
  it('writes at once, then pacingMs apart', async () => {
    const { transport, queue } = setup();
    queue.add(outgoing({ portnum: PORT.admin, id: 1 }).item, 1);
    queue.add(outgoing({ portnum: PORT.admin, id: 2 }).item, 1);
    await tick();
    expect(transport.write).toHaveBeenCalledTimes(1);
    expect(queue.pendingCount).toBe(1);
    await tick(200);
    expect(transport.write).toHaveBeenCalledTimes(2);
  });

  it('holds texts for textSpacingMs and lets other packets go first', async () => {
    const { context, queue } = setup();
    // Queued while the first text is being written.
    queue.add(outgoing({ portnum: PORT.text, id: 1 }).item, 1);
    queue.add(outgoing({ portnum: PORT.text, id: 2 }).item, 1);
    queue.add(outgoing({ portnum: PORT.admin, id: 3 }).item, 1);
    await tick(200);
    expect(context.events.filter((e) => e === 'tx.write')).toHaveLength(2);
    expect(queue.pendingCount).toBe(1);
    await tick(1_800);
    expect(queue.pendingCount).toBe(0);
  });

  it('writes nothing while the client is not ready or a reboot is pending', async () => {
    const { link, settings, transport, queue } = setup();
    link.ready = false;
    queue.add(outgoing().item, 1);
    await tick();
    link.ready = true;
    settings.isRebootPending = true;
    queue.pump();
    await tick();
    expect(transport.write).not.toHaveBeenCalled();
    settings.isRebootPending = false;
    queue.pump();
    await tick();
    expect(transport.write).toHaveBeenCalledTimes(1);
    expect(settings.writing).toHaveBeenCalledTimes(1);
  });
});

describe("SendQueue: the radio's TX queue", () => {
  it('waits while the radio has no free slot, and probes with one after queueFullProbeMs', async () => {
    const { context, transport, queue } = setup();
    queue.handleQueueStatus(queueStatus(0, 0));
    queue.add(outgoing().item, 1);
    await tick(29_999);
    expect(transport.write).not.toHaveBeenCalled();
    await tick(1);
    expect(transport.write).toHaveBeenCalledTimes(1);
    expect(context.emitted[0]).toEqual({ event: 'queueStatus', payload: { free: 0, maxlen: 16 } });
  });

  it('goes on as soon as a QueueStatus frees a slot', async () => {
    const { transport, queue } = setup();
    queue.handleQueueStatus(queueStatus(0, 0));
    queue.add(outgoing().item, 1);
    await tick(1_000);
    queue.handleQueueStatus(queueStatus(0, 3));
    await tick();
    expect(transport.write).toHaveBeenCalledTimes(1);
  });

  it('settles a packet on its QueueStatus and Routing reply', async () => {
    const { queue } = setup();
    const { item, handle } = outgoing({ wantAck: true });
    queue.add(item, 1);
    await tick();
    queue.handleQueueStatus(queueStatus(item.id, 15));
    queue.acked(item.id, NODES.bob, false);
    await expect(handle.result).resolves.toMatchObject({ status: 'acked', by: NODES.bob });
    const nak = outgoing({ wantAck: true, id: 5 });
    queue.add(nak.item, 1);
    await tick(2_000);
    const failed = { status: 'failed', code: 2, reason: 'X', problem: 'radio' } as const;
    queue.failed(nak.item.id, failed);
    await expect(nak.handle.result).resolves.toEqual(failed);
  });
});

describe('SendQueue: write failures', () => {
  it('puts a failed packet back at the front and retries after the backoff', async () => {
    const { context, transport, queue } = setup();
    transport.failNext = 2;
    const { item, handle } = outgoing();
    queue.add(item, 1);
    await tick();
    expect(context.events).toContain('tx.writeFailed');
    expect(queue.pendingCount).toBe(1);
    await tick(1_000);
    expect(transport.write).toHaveBeenCalledTimes(2);
    await tick(2_000);
    expect(transport.write).toHaveBeenCalledTimes(3);
    expect(queue.pendingCount).toBe(0);
    expect(await settledResult(handle)).toBe('pending');
  });

  it('waits for the link to come back after a failure on a dropped link', async () => {
    const { link, transport, queue } = setup();
    transport.failNext = 1;
    queue.add(outgoing().item, 1);
    link.up = false;
    await tick(60_000);
    expect(transport.write).toHaveBeenCalledTimes(1);
    link.up = true;
    queue.linkUp();
    queue.pump();
    await tick();
    expect(transport.write).toHaveBeenCalledTimes(2);
  });

  it('fails a whole settings transaction when one of its writes fails', async () => {
    const { context, settings, transport, queue } = setup();
    transport.failNext = 1;
    const commit = outgoing({ edit: { txn: 2, edit: 'commit' }, id: 1 });
    const after = outgoing({ edit: { txn: 2 }, id: 2 });
    queue.add(commit.item, 1);
    queue.add(after.item, 1);
    await tick();
    expect(settings.commitFailed).toHaveBeenCalledTimes(1);
    expect(settings.ended).toHaveBeenCalledWith(2);
    const failed = { status: 'failed', code: 0, reason: 'WRITE_FAILED', problem: 'radio' };
    await expect(commit.handle.result).resolves.toEqual(failed);
    await expect(after.handle.result).resolves.toEqual(failed);
    expect(context.events).toContain('tx.settingsCut');
  });
});

describe('SendQueue: link drops, withdraw and close', () => {
  it('fails the open settings transaction when the link drops', async () => {
    const { settings, link, queue } = setup();
    link.ready = false;
    const part = outgoing({ edit: { txn: 6 } });
    queue.add(part.item, 1);
    settings.openTxn = 6;
    queue.linkLost();
    await expect(part.handle.result).resolves.toMatchObject({ reason: 'LINK_LOST' });
    expect(queue.pendingCount).toBe(0);
  });

  it('takes back a packet not yet written, and nothing else', async () => {
    const { link, queue } = setup();
    link.ready = false;
    const { item, handle } = outgoing();
    queue.add(item, 1);
    expect(queue.withdraw(item.id + 1)).toBe(false);
    expect(queue.withdraw(item.id)).toBe(true);
    await expect(handle.result).resolves.toEqual({ status: 'cancelled' });
    await expect(handle.written).resolves.toBe(false);
  });

  it('cancels everything queued or waiting on close', async () => {
    const { queue } = setup();
    const sent = outgoing({ id: 1 });
    const queued = outgoing({ id: 2 });
    queue.add(sent.item, 1);
    queue.add(queued.item, 1);
    await tick();
    queue.cancelAll();
    await tick(10_000);
    await expect(sent.handle.result).resolves.toEqual({ status: 'cancelled' });
    await expect(queued.handle.result).resolves.toEqual({ status: 'cancelled' });
  });
});
