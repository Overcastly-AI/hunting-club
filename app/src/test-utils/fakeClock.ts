/**
 * Each test: Jest's fake timers from `now`. They move only when the test or Testing Library's
 * waits move them, never with the wall clock, so a test runs the same on a loaded CI machine as
 * alone: an undo window, an idle fade or a wait's timeout never runs out because the machine was
 * slow.
 */
export function fakeClockHooks(now: number) {
  beforeEach(() => {
    jest.useFakeTimers({ now });
  });
  afterEach(() => {
    jest.useRealTimers();
  });
}
