// Set-up shared by core's overdue tests. Not for production code.

import { CORE_CONFIG, type CoreConfig } from '../config';
import { resolveContext } from '../context';
import { OverdueMonitor } from '../overdue';
import type { OverdueContext } from '../overdueContext';
import { composeOverdue } from '../overdueParts';
import type { OverdueEvents, OverdueOptions } from '../overdueRules';
import { HOME, fixedSun, type Phone } from './party';

export const { graceMinutes, selfPromptMinutes, othersDelayMinutes, extendMinutes, alertJitterMs } =
  CORE_CONFIG.overdue;

/** Our check loop runs every minute, so a deadline is noticed within a minute. */
export const NOTICE = CORE_CONFIG.overdue.checkIntervalMs;

/** `p`'s overdue options: its check-ins and board, fixedSun(), everyone at HOME. */
const overdueOptions = (p: Phone, opts: Partial<OverdueOptions>): OverdueOptions => ({
  checkIns: p.checkIns,
  board: p.board,
  sun: fixedSun(),
  locationOf: () => HOME,
  ...opts,
});

export function monitor(p: Phone, opts: Partial<OverdueOptions> = {}) {
  return new OverdueMonitor(p.ctx, overdueOptions(p, opts)).start();
}

/** One of OverdueMonitor's events, as its collaborators sent it. */
export type OverdueEmitted = {
  [K in keyof OverdueEvents]: { event: K; payload: OverdueEvents[K] };
}[keyof OverdueEvents];

/**
 * OverdueMonitor's collaborators for `p`, wired as the monitor wires them (overdueParts.ts), with
 * what they emit and how often they said a change recorded, and the config they read.
 */
export function overdueParts(p: Phone, opts: Partial<OverdueOptions> = {}) {
  const emitted: OverdueEmitted[] = [];
  let changes = 0;
  const config: CoreConfig['overdue'] = { ...CORE_CONFIG.overdue, ...opts.config };
  const context: OverdueContext = {
    ctx: resolveContext(p.ctx),
    opts: overdueOptions(p, opts),
    config: () => config,
    emit: (event, payload) => emitted.push({ event, payload } as OverdueEmitted),
    changed: () => changes++,
  };
  const parts = composeOverdue(context);
  return { ...parts, context, config, emitted, changes: () => changes };
}
