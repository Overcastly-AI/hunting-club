// TracerouteTracker on its own: one traceroute at a time, its answer, and its time limits.

import { Portnums } from '../protobufs';
import { encodeRouteReport, type RouteReport } from '../codec/traceroute';
import {
  TRACEROUTE_INTERVAL_MS,
  TRACEROUTE_TIMEOUT_MS,
  type DeliveryResult,
} from '../meshClientTypes';
import { TracerouteTracker } from '../tracerouteTracker';
import { livePacket, testContext } from '../testing/collaboratorFixtures';
import { NODES, sentHandle, tick } from '../testing/fixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

const { bob: BOB, carol: CAROL, dave: DAVE } = NODES;
const REPORT: RouteReport = { towards: { relays: [CAROL, DAVE], snr: [5, 3, -1] } };

function setup(result: DeliveryResult = { status: 'sent' }) {
  const context = testContext();
  const send = jest.fn(() => sentHandle(result, 77));
  const tracker = new TracerouteTracker({ ...context, send });
  return { context, send, tracker };
}

/** A traceroute answer from `from` naming request `requestId`, handed to `tracker`. */
function answer(tracker: TracerouteTracker, from: number, requestId: number): void {
  const p = livePacket(from, Portnums.PortNum.TRACEROUTE_APP, encodeRouteReport(REPORT), {
    requestId,
  });
  if (p.payloadVariant.case === 'decoded') tracker.answer(p, p.payloadVariant.value);
}

describe('TracerouteTracker: sending and answers', () => {
  it('sends a stock traceroute on the channel given, and reads its answer', async () => {
    const { send, tracker } = setup();
    const result = tracker.run(BOB, 2);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        portnum: Portnums.PortNum.TRACEROUTE_APP,
        to: BOB,
        channel: 2,
        wantResponse: true,
      }),
    );
    answer(tracker, CAROL, 77);
    answer(tracker, BOB, 78);
    answer(tracker, BOB, 77);
    await expect(result).resolves.toEqual({ status: 'answered', report: REPORT });
  });

  it('is too soon while one waits, and for TRACEROUTE_INTERVAL_MS after one went', async () => {
    const { send, tracker } = setup();
    const first = tracker.run(BOB, 0);
    await expect(tracker.run(CAROL, 0)).resolves.toEqual({
      status: 'tooSoon',
      retryInMs: TRACEROUTE_TIMEOUT_MS,
    });
    await tick(1_000);
    answer(tracker, BOB, 77);
    await first;
    await expect(tracker.run(BOB, 0)).resolves.toEqual({
      status: 'tooSoon',
      retryInMs: TRACEROUTE_INTERVAL_MS - 1_000,
    });
    await tick(TRACEROUTE_INTERVAL_MS - 1_000);
    void tracker.run(BOB, 0);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('TracerouteTracker: endings', () => {
  it('gives up after TRACEROUTE_TIMEOUT_MS', async () => {
    const { tracker } = setup();
    const result = tracker.run(BOB, 0);
    await tick(TRACEROUTE_TIMEOUT_MS);
    await expect(result).resolves.toEqual({ status: 'noAnswer' });
  });

  it('is not sent when our radio did not take it, or the client closes', async () => {
    const refused = setup({ status: 'failed', code: 1, reason: 'X', problem: 'radio' });
    await expect(refused.tracker.run(BOB, 0)).resolves.toEqual({ status: 'notSent' });
    const closing = setup();
    const result = closing.tracker.run(BOB, 0);
    closing.tracker.cancel();
    await expect(result).resolves.toEqual({ status: 'notSent' });
  });
});
