// A fixed clock for tests whose result reads the time of day (the pill's next time, the
// sunset and the overdue alert), so they pass whenever CI runs them.
import { onTestFinished } from 'vitest';

/** The sample club's time zone (its property is in central Illinois). */
export const SAMPLE_TIME_ZONE = 'America/Chicago';

/**
 * Sets the clock to `iso` in the sample club's time zone for the rest of this test. Only Date is
 * faked, so timers and Testing Library's waits run as usual. A later `vi.useFakeTimers()` (once
 * rendered) fakes the timers too and keeps this clock. Everything is restored when the test ends,
 * pass or fail.
 */
export function atTime(iso: string) {
  vi.stubEnv('TZ', SAMPLE_TIME_ZONE);
  vi.useFakeTimers({ now: Date.parse(iso), toFake: ['Date'] });
  onTestFinished(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
}

/** The ISO timestamp of `ms` since the epoch (a date the club service would send). */
export const iso = (ms: number) => new Date(ms).toISOString();
