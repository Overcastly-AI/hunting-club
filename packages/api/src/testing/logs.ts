import type { LogLevel } from '../log';

/** One logged event as tests compare it: the line without its `time`. */
export type LoggedEvent = { level: LogLevel; msg: string } & Record<string, unknown>;

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/**
 * The lines written to the console, parsed. Each must be one JSON line with a level, a msg and
 * an ISO time; the time is dropped so tests can compare the rest.
 */
export function loggedEvents(lines: readonly unknown[]): LoggedEvent[] {
  return lines.map((line) => {
    if (typeof line !== 'string' || line.includes('\n')) throw new Error('not one log line');
    const { time, ...event } = JSON.parse(line) as LoggedEvent & { time?: unknown };
    if (typeof time !== 'string' || !ISO_TIME.test(time)) throw new Error('log line has no time');
    return event;
  });
}

/** The first argument of every call to a `console.log` spy. */
export const spiedLines = (spy: jest.SpyInstance) =>
  spy.mock.calls.map((call: unknown[]) => call[0]);
