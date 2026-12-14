import type { Plan, Subscription } from '@huntclub/shared';
import { isCompPlan, isEntitledStatus, SUBSCRIPTION_STATUS_LABELS } from '@huntclub/shared/enums';
import { BILLING_INTERVALS, CLUB_PRICING, type BillingInterval } from '@huntclub/shared/pricing';
import { DAY_MS } from '@huntclub/shared/time';
import type { Status } from './components/StatusBadge';
import { COMP_PLAN } from './pages/billingCopy';

/** A free trial "is ending" (warning dot on Billing) within this many days of its end. */
export const TRIAL_ENDING_DAYS = 3;

/** While trialing, paidThrough is the trial's end. */
const trialEnding = (sub: Subscription, now: number) =>
  sub.status === 'trialing' &&
  sub.paidThrough !== undefined &&
  Date.parse(sub.paidThrough) - now <= TRIAL_ENDING_DAYS * DAY_MS;

/** The club's status pill beside its name: Trial, Ending, Active or Past due; none otherwise. */
export function clubStatus(sub: Subscription | null, now = Date.now()): Status | undefined {
  if (!sub) return undefined;
  switch (sub.status) {
    case 'trialing':
      return trialEnding(sub, now) ? 'ending' : 'trial';
    case 'active':
      return sub.cancelAtPeriodEnd ? 'ending' : 'active';
    case 'past_due':
    case 'unpaid':
      return 'pastDue';
    default:
      return undefined;
  }
}

/**
 * A complimentary pilot plan the club is on now (an operator granted it): no price, no card and
 * no Stripe portal; it ends on its last day like any plan that does not renew.
 */
export const onCompPlan = (sub: Subscription | null): boolean =>
  sub !== null && isCompPlan(sub) && isEntitledStatus(sub.status);

/** The plan in a word, where its status is summed up (My club, Club settings): Not started without one. */
export const subscriptionLabel = (sub: Subscription | null): string =>
  onCompPlan(sub) ? COMP_PLAN.label : sub ? SUBSCRIPTION_STATUS_LABELS[sub.status] : 'Not started';

/** Why Billing carries a warning dot in the nav: payment past due or the trial ending. */
export type BillingAlert = 'pastDue' | 'trialEnding';

export const BILLING_ALERT_LABELS: Record<BillingAlert, string> = {
  pastDue: 'Payment past due',
  trialEnding: 'Free trial ending',
};

/** Billing's status Badge for each alert (its tone, icon and short word). */
export const BILLING_ALERT_STATUS: Record<BillingAlert, Status> = {
  pastDue: 'pastDue',
  trialEnding: 'ending',
};

export function billingAlert(sub: Subscription | null, now = Date.now()): BillingAlert | undefined {
  if (!sub) return undefined;
  if (sub.status === 'past_due' || sub.status === 'unpaid') return 'pastDue';
  return trialEnding(sub, now) ? 'trialEnding' : undefined;
}

/** A price as Billing sets it: the amount and what it is per ("$100", "year"). */
export interface PlanPrice {
  amount: string;
  per: BillingInterval;
}

/**
 * The plan as Billing shows it: its name (the plan record) and its price and cycle (CLUB_PRICING)
 * under the name (the free trial is said under Status). A subscription synced
 * before the interval was recorded (PR 129) has none: it shows both prices, the default first, so
 * the card never goes without a price.
 */
export function planLabel(
  sub: Subscription,
  plans: readonly Plan[],
): { value: string; prices: readonly PlanPrice[] } {
  const name = plans.find((p) => p.id === sub.planId)?.name ?? 'Club';
  const per: readonly BillingInterval[] = sub.interval ? [sub.interval] : BILLING_INTERVALS;
  return {
    value: name,
    prices: per.map((interval) => ({
      amount: CLUB_PRICING.intervals[interval].amount,
      per: interval,
    })),
  };
}
