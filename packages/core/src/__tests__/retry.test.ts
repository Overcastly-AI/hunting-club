import type { DeliveryResult, SendHandle } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { CORE_CONFIG } from '../config';
import { resolveContext } from '../context';
import { Retrier, helpRetryDelay } from '../retry';
import { T0, party } from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

/** The help schedule with no jitter, so each delay is known. */
const SCHEDULE = { ...CORE_CONFIG.help, jitter: 0 };

/** Copies the Retrier hands the radio, each settled by the test (as the radio queue answers). */
function radioQueue() {
  const copies: ((result: DeliveryResult) => void)[] = [];
  const send = (): SendHandle => ({
    id: copies.length + 1,
    result: new Promise<DeliveryResult>((settle) => copies.push(settle)),
  });
  return { copies, send };
}

describe('Retrier start() after stop()', () => {
  it('with a copy still in the radio queue: none piled on it, and the next goes once it settled', async () => {
    const { phones } = await party({ size: 2 });
    const { copies, send } = radioQueue();
    const sent: number[] = [];
    const settled: DeliveryResult[] = [];
    const retrier = new Retrier(resolveContext(phones[0]!.ctx), SCHEDULE, {
      send,
      sent: (attempts) => sent.push(attempts),
      settled: (result) => settled.push(result),
    });

    retrier.start();
    retrier.stop();
    retrier.start(1);
    // Airtime: the first copy is still waiting in the radio queue, so no second one yet.
    expect(retrier.active).toBe(true);
    expect(copies).toHaveLength(1);

    copies[0]!({ status: 'sent' });
    await tick(0);
    // Its result still reaches the hooks (a reply under the same packet id stops on it).
    expect(settled).toEqual([{ status: 'sent' }]);
    await tick(helpRetryDelay(1, SCHEDULE));
    expect(copies).toHaveLength(2);
    expect(sent).toEqual([1, 2]);
    retrier.stop();
  });

  it('stopped with a copy in flight and never started again: no more copies', async () => {
    const { phones } = await party({ size: 2 });
    const { copies, send } = radioQueue();
    const retrier = new Retrier(resolveContext(phones[0]!.ctx), SCHEDULE, { send });

    retrier.start();
    retrier.stop();
    copies[0]!({ status: 'timeout' });
    await tick(SCHEDULE.maxMs * 4);
    expect(copies).toHaveLength(1);
    expect(retrier.active).toBe(false);
  });
});
