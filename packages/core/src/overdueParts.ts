/**
 * OverdueMonitor's collaborators, made and wired to each other (overdue.ts). Each owns its state
 * and reaches the others only through the small interface its constructor takes.
 */
import { AlertSender } from './overdueAlerts';
import type { OverdueContext } from './overdueContext';
import { OverdueRecord } from './overdueRecord';
import { OthersOverdue } from './othersOverdue';
import { SelfOverdue } from './selfOverdue';

export interface OverdueParts {
  /** What was raised and alerted. */
  readonly record: OverdueRecord;
  /** The OverdueAlert on the air, and where hunters are: shared by our deadline and others'. */
  readonly alerts: AlertSender;
  /** Our own deadline: "Still out?", then our alert. */
  readonly self: SelfOverdue;
  /** Others' deadlines: one phone alerts after a random moment. */
  readonly others: OthersOverdue;
}

export function composeOverdue(context: OverdueContext): OverdueParts {
  const record = new OverdueRecord((event) => context.emit('overdue', event));
  const alerts = new AlertSender({ ...context, record });
  return {
    record,
    alerts,
    self: new SelfOverdue({ ...context, record, alerts }),
    others: new OthersOverdue({ ...context, record, alerts }),
  };
}
