import { helpRetryDelay } from '@huntclub/core';
import type { TimerHandle } from '@huntclub/mesh';

import { BACKOFF_FACTOR, type BleSettings } from './bleTransportOptions';

/**
 * BleTransport's reconnects after a drop: one pending at a time, each delay double the last (core's
 * capped exponential backoff) up to `maxBackoffMs`, counted from 1 until the link is up again.
 */
export class ReconnectSchedule {
  /** Reconnects scheduled since the link was last up (0: none). */
  attempt = 0;
  private timer?: TimerHandle;

  constructor(
    private readonly settings: Pick<BleSettings, 'timers' | 'initialBackoffMs' | 'maxBackoffMs'>,
    /** The app wants a link: reconnects are scheduled only then. */
    private readonly isWanted: () => boolean,
    /** A reconnect was scheduled (BleTransport's 'reconnecting' event). */
    private readonly onScheduled: (e: { attempt: number; delayMs: number }) => void,
  ) {}

  /** Runs `retry` after the next delay, unless the link is not wanted or a reconnect is pending. */
  schedule(retry: () => void): void {
    if (!this.isWanted() || this.timer !== undefined) return;
    this.attempt += 1;
    const delayMs = helpRetryDelay(this.attempt, {
      initialMs: this.settings.initialBackoffMs,
      factor: BACKOFF_FACTOR,
      maxMs: this.settings.maxBackoffMs,
      jitter: 0,
    });
    this.onScheduled({ attempt: this.attempt, delayMs });
    this.timer = this.settings.timers.setTimeout(() => {
      this.timer = undefined;
      retry();
    }, delayMs);
  }

  clear(): void {
    if (this.timer !== undefined) {
      this.settings.timers.clearTimeout(this.timer);
      this.timer = undefined;
    }
  }
}
