// One club sync at a time (singleFlight.ts): calls during a run share one run after it.
import { singleFlight } from '../singleFlight';

/** A run the test finishes by hand, numbered in the order the runs started. */
function runs() {
  const started: { n: number; finish: (value?: unknown) => void; fail: (e: unknown) => void }[] =
    [];
  const work = () =>
    new Promise<number>((resolve, reject) => {
      const n = started.length + 1;
      started.push({ n, finish: () => resolve(n), fail: reject });
    });
  return { started, work };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

it('runs once at a time; calls meanwhile share one run that starts after it', async () => {
  const flight = singleFlight<number>();
  const { started, work } = runs();
  const first = flight(work);
  const second = flight(work);
  const third = flight(work);
  expect(second).toBe(third);
  expect(started).toHaveLength(1);

  started[0]!.finish();
  expect(await first).toBe(1);
  await settle();
  // The waiting run started as soon as the first ended, never alongside it.
  expect(started).toHaveLength(2);
  started[1]!.finish();
  expect(await second).toBe(2);
  expect(started).toHaveLength(2);
});

it('starts the waiting run before anyone awaiting the first resumes', async () => {
  const flight = singleFlight<number>();
  const { started, work } = runs();
  const first = flight(work);
  void flight(work);
  // A caller that calls again as soon as the first run ends waits for a third run.
  const after = first.then(() => flight(work));
  started[0]!.finish();
  await first;
  await settle();
  expect(started).toHaveLength(2);
  started[1]!.finish();
  await settle();
  expect(started).toHaveLength(3);
  started[2]!.finish();
  expect(await after).toBe(3);
});

it('a failed run fails its callers and the next call runs again', async () => {
  const flight = singleFlight<number>();
  const { started, work } = runs();
  const first = flight(work);
  const waiting = flight(work);
  started[0]!.fail(new Error('no signal'));
  await expect(first).rejects.toThrow('no signal');
  await settle();
  started[1]!.finish();
  expect(await waiting).toBe(2);
  const thrown = flight(() => {
    throw new Error('at once');
  });
  await expect(thrown).rejects.toThrow('at once');
  const again = flight(work);
  started[2]!.finish();
  expect(await again).toBe(3);
});
