/** The billing events (product order item 4) a Stripe event makes (stripeEvents.ts). */
import type { StripePayment, StripeSubscription } from '@huntclub/shared';
import type { ServiceEventInput } from '../productEvents';

/**
 * The service's billing events one Stripe event makes (product order item 4), from what changed on
 * the subscription's own item (`previous` to `changed`) and the payment it reports. Each is keyed
 * by its subscription or invoice and dated by Stripe, so another Stripe event about the same
 * action finds it already there.
 * - trial_started: trialStartedAt first set. subscription_activated: firstPaidAt first set.
 * - subscription_renewed: a paid renewal invoice once it had paid before.
 * - payment_failed: each failed try at an invoice. subscription_canceled: status became canceled.
 */
export function lifecycleEvents(
  previous: StripeSubscription | undefined,
  changed: StripeSubscription,
  payment: StripePayment | undefined,
  now: string,
): ServiceEventInput[] {
  const { clubId, livemode, interval, stripeSubscriptionId: subscription } = changed;
  const base = { clubId, ...(livemode === undefined ? {} : { livemode }) };
  const extras = interval === undefined ? {} : { interval };
  const reason = changed.cancelReason;
  const failed = payment?.outcome === 'failed' ? payment : undefined;
  const renewed = payment?.outcome === 'paid' && payment.renewal && previous?.firstPaidAt;
  const all: (Omit<ServiceEventInput, 'clubId' | 'livemode'> | false)[] = [
    !previous?.trialStartedAt &&
      !!changed.trialStartedAt && {
        event: 'trial_started',
        at: changed.trialStartedAt,
        scope: subscription,
        extras,
      },
    !previous?.firstPaidAt &&
      !!changed.firstPaidAt && {
        event: 'subscription_activated',
        at: changed.firstPaidAt,
        scope: subscription,
        extras,
      },
    !!renewed && {
      event: 'subscription_renewed',
      at: payment.at,
      scope: payment.invoiceId,
      extras,
    },
    !!failed && {
      event: 'payment_failed',
      at: failed.at,
      scope: `${failed.invoiceId}#${failed.attempt}`,
      extras: { ...extras, attempt: failed.attempt },
    },
    changed.status === 'canceled' &&
      previous?.status !== 'canceled' && {
        event: 'subscription_canceled',
        at: changed.canceledAt ?? now,
        scope: subscription,
        extras: { ...extras, ...(reason ? { reason } : {}) },
      },
  ];
  return all.filter((e) => e !== false).map((e) => ({ ...base, ...e }));
}
