// Set-up shared by core's overdue tests. Not for production code.

import { CORE_CONFIG } from '../config';
import { OverdueMonitor } from '../overdue';
import type { OverdueOptions } from '../overdueRules';
import { HOME, fixedSun, type Phone } from './party';

export const { graceMinutes, selfPromptMinutes, othersDelayMinutes, extendMinutes, alertJitterMs } =
  CORE_CONFIG.overdue;

/** Our check loop runs every minute, so a deadline is noticed within a minute. */
export const NOTICE = CORE_CONFIG.overdue.checkIntervalMs;

export function monitor(p: Phone, opts: Partial<OverdueOptions> = {}) {
  return new OverdueMonitor(p.ctx, {
    checkIns: p.checkIns,
    board: p.board,
    sun: fixedSun(),
    locationOf: () => HOME,
    ...opts,
  }).start();
}
