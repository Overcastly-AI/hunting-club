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

/**
 * Each test: this phone's own time zone (deviceTimeZone, as Intl reads it on iOS and Android) is
 * `timeZone`, so a test that tells a day or a clock time on the phone's zone (localTimeZone)
 * passes wherever CI runs. Jest's `process.env` is the test's own copy, so TZ cannot do this.
 */
export function deviceTimeZoneHooks(timeZone: string) {
  let spy: jest.SpyInstance | undefined;
  beforeEach(() => {
    const read = Intl.DateTimeFormat.prototype.resolvedOptions;
    spy = jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
      this: Intl.DateTimeFormat,
    ) {
      return { ...read.call(this), timeZone };
    });
  });
  afterEach(() => {
    spy?.mockRestore();
  });
}
