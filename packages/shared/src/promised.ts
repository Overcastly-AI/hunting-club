/**
 * Runs `work` now and answers as an async function would: its value as a resolved promise, a
 * throw as a rejected one. For an interface's async method whose work never awaits (in-memory
 * stores and fakes), without an `async` that awaits nothing.
 */
export function promised<T>(work: () => T | PromiseLike<T>): Promise<T> {
  // The executor runs at once, and a throw inside it rejects the promise.
  return new Promise<T>((resolve) => resolve(work()));
}

/**
 * Runs `work` over items with at most `limit` in flight (the map-pack builder's tile fetches, the
 * metrics job's day reads). The results come in the order the work finished, not the items'.
 */
export async function pool<T, R>(
  items: Iterable<T>,
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const queue = [...items];
  const results: R[] = [];
  const runners = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift())
      results.push(await work(item));
  });
  await Promise.all(runners);
  return results;
}
