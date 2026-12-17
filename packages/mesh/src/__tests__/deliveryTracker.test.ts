// DeliveryTracker on its own: QueueStatus, Routing acks and naks, and link drops.

import { Mesh } from '../protobufs';
import { PORT } from '../codec/ports';
import { DeliveryTracker } from '../deliveryTracker';
import { QUEUE_FULL_RES } from '../transports/FakeTransport';
import { emittedOf, outgoing, settledResult, testContext } from '../testing/collaboratorFixtures';
import { NODES, tick } from '../testing/fixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

const { alice: ALICE, bob: BOB, carol: CAROL } = NODES;

function setup() {
  const context = testContext();
  const resume = jest.fn();
  const tracker = new DeliveryTracker({
    ...context,
    ackTimeoutMs: 10_000,
    queueStatusTimeoutMs: 1_000,
    myNodeNum: () => ALICE,
    resume,
  });
  return { context, resume, tracker };
}

const queueStatus = (meshPacketId: number, res = 0) =>
  ({ res, free: 10, maxlen: 16, meshPacketId }) as Mesh.QueueStatus;

describe('DeliveryTracker: QueueStatus', () => {
  it('settles a packet that wants no ack as sent once the radio takes it', async () => {
    const { tracker } = setup();
    const { item, handle } = outgoing({ wantAck: false });
    tracker.writing(item);
    expect(tracker.unansweredCount).toBe(1);
    tracker.queueStatus(queueStatus(item.id));
    expect(tracker.unansweredCount).toBe(0);
    await expect(handle.result).resolves.toEqual({ status: 'sent' });
    await expect(handle.written).resolves.toBe(true);
  });

  it('fails a packet the radio rejects, and emits a nak', async () => {
    const { context, tracker } = setup();
    const { item, handle } = outgoing();
    tracker.writing(item);
    tracker.queueStatus(queueStatus(item.id, QUEUE_FULL_RES));
    await expect(handle.result).resolves.toMatchObject({ status: 'failed', code: QUEUE_FULL_RES });
    expect(emittedOf(context.emitted, 'nak')).toMatchObject([{ packetId: item.id }]);
    expect(context.events).toEqual(['tx.rejected']);
  });

  it('ignores a QueueStatus for a packet it is not waiting on', async () => {
    const { tracker } = setup();
    const { item, handle } = outgoing();
    tracker.writing(item);
    tracker.queueStatus(queueStatus(item.id + 1));
    expect(await settledResult(handle)).toBe('pending');
  });
});

describe('DeliveryTracker: writes without a QueueStatus', () => {
  it('assumes a written packet accepted when no QueueStatus comes, and resumes', async () => {
    const { resume, tracker } = setup();
    const { item, handle } = outgoing({ wantAck: false });
    tracker.writing(item);
    tracker.written(item, false);
    await tick(999);
    expect(await settledResult(handle)).toBe('pending');
    await tick(1);
    await expect(handle.result).resolves.toEqual({ status: 'sent' });
    expect(resume).toHaveBeenCalledTimes(1);
  });

  it('accepts at once a packet written as the link dropped', async () => {
    const { tracker } = setup();
    const { item, handle } = outgoing({ wantAck: false });
    tracker.writing(item);
    tracker.written(item, true);
    await expect(handle.result).resolves.toEqual({ status: 'sent' });
  });

  it('forgets a packet whose write failed', () => {
    const { tracker } = setup();
    const { item } = outgoing();
    tracker.writing(item);
    tracker.writeFailed(item);
    expect(tracker.unansweredCount).toBe(0);
  });
});

describe('DeliveryTracker: Routing replies', () => {
  it('settles an acked packet, and times out one never acked', async () => {
    const { context, tracker } = setup();
    const acked = outgoing({ wantAck: true });
    const never = outgoing({ wantAck: true, id: 99 });
    for (const { item } of [acked, never]) {
      tracker.writing(item);
      tracker.queueStatus(queueStatus(item.id));
    }
    tracker.acked(acked.item.id, ALICE, true);
    await expect(acked.handle.result).resolves.toEqual({
      status: 'acked',
      by: ALICE,
      implicit: true,
    });
    await tick(10_000);
    await expect(never.handle.result).resolves.toEqual({ status: 'timeout' });
    expect(context.events).toContain('tx.ackTimeout');
  });

  it("settles a direct message only on its destination's ack", async () => {
    const { tracker } = setup();
    const { item, handle } = outgoing({ wantAck: true, to: BOB });
    tracker.writing(item);
    tracker.queueStatus(queueStatus(item.id));
    tracker.acked(item.id, ALICE, true);
    tracker.acked(item.id, CAROL, false);
    expect(await settledResult(handle)).toBe('pending');
    tracker.acked(item.id, BOB, false);
    await expect(handle.result).resolves.toEqual({ status: 'acked', by: BOB, implicit: false });
  });

  it('fails a packet on a nak, and ignores a nak for nothing it sent', async () => {
    const { tracker } = setup();
    const failed = { status: 'failed', code: 5, reason: 'X', problem: 'radio' } as const;
    const early = outgoing({ wantAck: true });
    tracker.writing(early.item);
    tracker.failed(early.item.id, failed);
    tracker.failed(12345, failed);
    await expect(early.handle.result).resolves.toEqual(failed);
  });
});

describe('DeliveryTracker: link drops and endings', () => {
  it('accepts what was written before the drop, except the packet still in flight', async () => {
    const { tracker } = setup();
    const before = outgoing({ wantAck: false, id: 1 });
    const inFlight = outgoing({ wantAck: false, id: 2 });
    tracker.writing(before.item);
    tracker.writing(inFlight.item);
    tracker.linkLost(inFlight.item);
    await expect(before.handle.result).resolves.toEqual({ status: 'sent' });
    expect(await settledResult(inFlight.handle)).toBe('pending');
  });

  it('settles admin requests to our own radio as sent when the link drops', async () => {
    const { tracker } = setup();
    const admin = outgoing({ portnum: PORT.admin, to: ALICE, wantAck: true });
    const text = outgoing({ wantAck: true, id: 7 });
    for (const { item } of [admin, text]) {
      tracker.writing(item);
      tracker.queueStatus(queueStatus(item.id));
    }
    tracker.linkLost(undefined);
    await expect(admin.handle.result).resolves.toEqual({ status: 'sent' });
    expect(await settledResult(text.handle)).toBe('pending');
  });

  it('cuts one settings transaction, and cancels everything on close', async () => {
    const { tracker } = setup();
    const failed = { status: 'failed', code: 0, reason: 'LINK_LOST', problem: 'radio' } as const;
    const part = outgoing({ edit: { txn: 4 }, id: 1 });
    const other = outgoing({ id: 2 });
    tracker.writing(part.item);
    tracker.writing(other.item);
    tracker.cutTxn(4, failed);
    await expect(part.handle.result).resolves.toEqual(failed);
    await expect(part.handle.written).resolves.toBe(false);
    tracker.cancelAll();
    await expect(other.handle.result).resolves.toEqual({ status: 'cancelled' });
  });
});
