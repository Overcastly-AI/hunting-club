/**
 * What OverdueMonitor's collaborators share (overdue.ts): the core context, the monitor's options
 * and config, and the monitor's own events, handed to them as functions (never the monitor).
 */
import type { CoreConfig } from './config';
import type { ResolvedContext } from './context';
import type { OverdueEvents, OverdueOptions } from './overdueRules';

/** Emits one of OverdueMonitor's events. */
export type OverdueEmit = <K extends keyof OverdueEvents>(
  event: K,
  payload: OverdueEvents[K],
) => void;

export interface OverdueContext {
  readonly ctx: ResolvedContext;
  readonly opts: OverdueOptions;
  /** The overdue config now: a club admin can change the grace time (setGraceMinutes). */
  readonly config: () => CoreConfig['overdue'];
  readonly emit: OverdueEmit;
  /** What the monitor's `state` returns changed (its 'state' event). */
  readonly changed: () => void;
}
