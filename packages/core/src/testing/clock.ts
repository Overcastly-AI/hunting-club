// Fake timers for core's own tests. Not for production code.
import { tick } from '@huntclub/mesh/testing';
import { CORE_CONFIG, MINUTE_MS } from '../config';
import { T0 } from './party';

/** Fake timers from T0 around each test of the file or describe that calls it. */
export function fakeTimersFromT0(): void {
  beforeEach(() => jest.useFakeTimers({ now: T0 }));
  afterEach(() => jest.useRealTimers());
}

/** fixedSun(): sunset 23:00 UTC, so with 30 min grace the deadline is 23:30 UTC. */
export const SUNSET = Date.UTC(2026, 10, 26, 23);

/** Our overdue deadline under fixedSun() and the default grace. */
export const DEADLINE = SUNSET + CORE_CONFIG.overdue.graceMinutes * MINUTE_MS;

/** Advance fake time to an absolute moment. */
export const until = (at: number) => tick(at - Date.now());
