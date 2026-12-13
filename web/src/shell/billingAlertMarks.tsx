// How the shell marks Billing when it needs you: on the sidebar item, the tab bar and the More sheet.
import { BILLING_ALERT_LABELS, BILLING_ALERT_STATUS, type BillingAlert } from '../billingStatus';
import { StatusBadge } from '../components/StatusBadge';

/** Billing's status Badge (icon and word, never colour alone): "Past due", "Ending". */
export function AlertBadge(props: { alert: BillingAlert }) {
  return <StatusBadge status={BILLING_ALERT_STATUS[props.alert]} aria-hidden="true" />;
}

/** Why Billing needs you, for screen readers, read after the page's name. */
export function AlertReason(props: { alert: BillingAlert }) {
  return <span className="sr-only">, {BILLING_ALERT_LABELS[props.alert]}</span>;
}
