/**
 * What MeshClient's collaborators share (MeshClient.ts): the clock, timers, logger and the
 * client's own event emitter, and the send queue's timing from MeshClientOptions with its defaults.
 */
import type { Backoff, Timers } from './runtime';
import { FIRMWARE_TEXT_RATE_LIMIT_MS } from './firmware';
import {
  TEXT_SPACING_MARGIN_MS,
  WRITE_RETRY,
  type MeshClientEvents,
  type MeshClientOptions,
  type MeshLogger,
} from './meshClientTypes';

/** Emits one of MeshClient's events (MeshClient hands its collaborators this, not itself). */
export type MeshEmit = <K extends keyof MeshClientEvents>(
  event: K,
  payload: MeshClientEvents[K],
) => void;

/** The clock, timers, logger and events every collaborator of MeshClient runs on. */
export interface ClientContext {
  readonly timers: Timers;
  readonly now: () => number;
  readonly log: MeshLogger;
  readonly emit: MeshEmit;
}

/** How the send queue paces writes and how long it waits on the radio (MeshClientOptions). */
export interface SendTiming {
  readonly pacingMs: number;
  readonly textSpacingMs: number;
  readonly ackTimeoutMs: number;
  readonly queueStatusTimeoutMs: number;
  readonly queueFullProbeMs: number;
  readonly writeRetry: Backoff;
}

/** The send queue's timing: what the options say, or the defaults they document. */
export function sendTiming(opts: MeshClientOptions): SendTiming {
  return {
    pacingMs: opts.pacingMs ?? 200,
    textSpacingMs: opts.textSpacingMs ?? FIRMWARE_TEXT_RATE_LIMIT_MS + TEXT_SPACING_MARGIN_MS,
    ackTimeoutMs: opts.ackTimeoutMs ?? 120_000,
    queueStatusTimeoutMs: opts.queueStatusTimeoutMs ?? 5_000,
    queueFullProbeMs: opts.queueFullProbeMs ?? 30_000,
    writeRetry: { ...WRITE_RETRY, ...opts.writeRetry },
  };
}
