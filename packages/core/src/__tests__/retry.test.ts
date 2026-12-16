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

/** A copy the Retrier handed the radio: the test says when the link took it and how it settled. */
interface Copy {
  handle: SendHandle;
  write: (written?: boolean) => void;
  settle: (result: DeliveryResult) => void;
}

/** Copies the Retrier hands the radio, each written and settled by the test. */
function radioQueue() {
  const copies: Copy[] = [];
  const send = (): SendHandle => {
    const copy = { write: () => undefined, settle: () => undefined } as unknown as Copy;
    copy.handle = {
      id: copies.length + 1,
      written: new Promise<boolean>((w) => (copy.write = (written = true) => w(written))),
      result: new Promise<DeliveryResult>((settle) => (copy.settle = settle)),
    };
    copies.push(copy);
    return copy.handle;
  };
  return { copies, send };
}

/** A Retrier on a party phone over `radioQueue`, with what its hooks were told. */
async function retrier() {
  const { phones } = await party({ size: 2 });
  const phone = phones[0]!;
  const { copies, send } = radioQueue();
  const sent: number[] = [];
  const settled: DeliveryResult[] = [];
  const r = new Retrier(resolveContext(phone.ctx), SCHEDULE, {
    send,
    sent: (attempts) => sent.push(attempts),
    settled: (result) => settled.push(result),
  });
  /** Another phone's text, heard by this one: the radio waking the app. */
  const hearRadio = async () => {
    phones[1]!.client.sendText('heard', { wantAck: false });
    await tick(1_000);
  };
  return { retrier: r, copies, sent, settled, client: phone.client, hearRadio };
}

describe('Retrier start() after stop()', () => {
  it('a new run sends its first copy at once, even with the last run’s copy still in the radio queue', async () => {
    const { retrier: r, copies, sent, settled } = await retrier();

    r.start();
    copies[0]!.write();
    await tick(0);
    r.stop();
    r.start();
    // The first copy of a new run never waits on an earlier run's (asking again after "I'm OK").
    expect(copies).toHaveLength(2);
    copies[1]!.write();
    await tick(0);
    expect(sent).toEqual([1, 1]);

    // The old copy's result belongs to the old run: it neither counts nor reaches the hooks.
    copies[0]!.settle({ status: 'sent' });
    await tick(0);
    expect(settled).toEqual([]);
    r.stop();
  });

  it('stopped with a copy in flight and never started again: no more copies', async () => {
    const { retrier: r, copies } = await retrier();
    r.start();
    copies[0]!.write();
    r.stop();
    copies[0]!.settle({ status: 'timeout' });
    await tick(SCHEDULE.maxMs * 4);
    expect(copies).toHaveLength(1);
    expect(r.active).toBe(false);
  });
});

// Safety audit (2026-12-16): "Sent once" showed while the copy sat on the phone, link down.
describe('Retrier counts a copy once it left the phone', () => {
  it('a copy waiting for the link is not counted, and piles no others on it', async () => {
    const { retrier: r, copies, sent } = await retrier();
    r.start();
    await tick(SCHEDULE.maxMs * 4);
    expect(copies).toHaveLength(1);
    expect(sent).toEqual([]);
    expect(r.attempts).toBe(0);

    // The link takes it: one copy sent, and the retries go on from there.
    copies[0]!.write();
    await tick(0);
    expect(sent).toEqual([1]);
    copies[0]!.settle({ status: 'timeout' });
    await tick(helpRetryDelay(1, SCHEDULE));
    expect(copies).toHaveLength(2);
    r.stop();
  });

  it('one settled without leaving the phone (cancelled) is never counted', async () => {
    const { retrier: r, copies, sent } = await retrier();
    r.start();
    copies[0]!.write(false);
    copies[0]!.settle({ status: 'cancelled' });
    await tick(0);
    expect(sent).toEqual([]);
    r.stop();
  });
});

describe('Retrier stop() with a copy not yet counted', () => {
  it('takes back a copy still on the phone; one being written counts as sent', async () => {
    const { retrier: r, copies, sent, client } = await retrier();
    const withdraw = jest.spyOn(client, 'withdraw').mockReturnValueOnce(true);
    r.start();
    r.stop();
    expect(withdraw).toHaveBeenCalledWith(copies[0]!.handle.id);
    expect(sent).toEqual([]);

    // The link is writing it (it can't be taken back): it goes, so it counts.
    withdraw.mockReturnValueOnce(false);
    r.start();
    r.stop();
    expect(sent).toEqual([1]);
    expect(r.attempts).toBe(1);
    // Its write then lands: still one.
    copies[1]!.write();
    await tick(0);
    expect(sent).toEqual([1]);
  });

  it('leaves a copy that already went', async () => {
    const { retrier: r, copies, client } = await retrier();
    const withdraw = jest.spyOn(client, 'withdraw');
    r.start();
    copies[0]!.write();
    await tick(0);
    r.stop();
    expect(withdraw).not.toHaveBeenCalled();
  });
});

// Safety audit (2026-12-16): iOS suspends the app's timers in the background; the radio wakes it.
describe('Retrier sends a due copy when the radio wakes the app', () => {
  it('a packet heard after the due time sends the copy its timer had not', async () => {
    const { retrier: r, copies, hearRadio } = await retrier();
    r.start();
    copies[0]!.write();
    copies[0]!.settle({ status: 'sent' });
    await tick(0);
    // Not due yet: a packet heard now changes nothing.
    await hearRadio();
    expect(copies).toHaveLength(1);
    // The clock moves on while no timer fires (a suspended app), then the radio is heard.
    jest.setSystemTime(Date.now() + helpRetryDelay(1, SCHEDULE));
    await hearRadio();
    expect(copies).toHaveLength(2);
    r.stop();
  });

  it('stopped, it no longer follows the radio', async () => {
    const { retrier: r, copies, hearRadio } = await retrier();
    r.start();
    copies[0]!.write();
    copies[0]!.settle({ status: 'sent' });
    await tick(0);
    r.stop();
    jest.setSystemTime(Date.now() + SCHEDULE.maxMs * 4);
    await hearRadio();
    expect(copies).toHaveLength(1);
  });
});
