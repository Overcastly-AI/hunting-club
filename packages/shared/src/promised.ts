/**
 * Runs `work` now and answers as an async function would: its value as a resolved promise, a
 * throw as a rejected one. For an interface's async method whose work never awaits (in-memory
 * stores and fakes), without an `async` that awaits nothing.
 */
export function promised<T>(work: () => T | PromiseLike<T>): Promise<T> {
  // The executor runs at once, and a throw inside it rejects the promise.
  return new Promise<T>((resolve) => resolve(work()));
}
