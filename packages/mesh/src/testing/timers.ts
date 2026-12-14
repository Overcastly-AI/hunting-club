// Fake timers for mesh's own tests. Not for production code.

/** Jest's fake timers around each test of the file or describe that calls it. */
export function fakeTimers(): void {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
}
