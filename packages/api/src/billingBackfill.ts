/**
 * Backfill of the subscription lifecycle fields and billing events (product order item 4) for
 * clubs whose subscription was synced before them (infra/README.md, "Billing backfill"). Each
 * club's subscription goes through the webhook's own path: its current state from Stripe
 * (subscriptionState) and its first paid invoice as the payment, applied by club-data's
 * applyStripeEvent under an event id made from the subscription id. So it is safe to run twice:
 * the second run is a `duplicate` and changes nothing, and the events it makes (trial_started,
 * subscription_activated, subscription_canceled) are keyed by the subscription, so a webhook event
 * about the same action never adds a second. Prints and returns ids and outcomes only.
 */
import { type ApplyStripeEventResult, type ClubData, SERVICE } from '@huntclub/club-data';
import { type StripePayment, type StripePrices } from '@huntclub/shared';
import { paymentOf, type StripeApi, type SubscriptionSkip, subscriptionState } from './billing';

export interface BillingBackfillDeps {
  data: ClubData;
  stripe: StripeApi;
  prices: StripePrices;
}

/** What the backfill did for one club. */
export type BillingBackfillOutcome = ApplyStripeEventResult | SubscriptionSkip | 'no_subscription';

/** The backfill's event id for a subscription: the same on every run (stripeEventIdSchema). */
export const backfillEventId = (subscriptionId: string) =>
  `evt_backfill_${subscriptionId.replace(/[^A-Za-z0-9_]/g, '_')}`;

/** The subscription's first payment with money taken, never counted as a renewal. */
async function firstPayment(
  stripe: StripeApi,
  subscriptionId: string,
): Promise<StripePayment | undefined> {
  const paid = (await stripe.listPaidInvoices(subscriptionId))
    .map((invoice) => paymentOf(invoice, 'paid', new Date().toISOString()))
    .filter((payment) => payment !== undefined)
    .sort((a, b) => a.at.localeCompare(b.at));
  return paid[0] && { ...paid[0], renewal: false };
}

/** Backfills one club's followed subscription from Stripe. */
export async function backfillClubBilling(
  deps: BillingBackfillDeps,
  clubId: string,
): Promise<BillingBackfillOutcome> {
  const billing = await deps.data.getSubscription(SERVICE, clubId);
  // A complimentary plan (an operator's grant) has no Stripe subscription to backfill from.
  if (!billing?.stripeSubscriptionId) return 'no_subscription';
  const sub = await deps.stripe.retrieveSubscription(billing.stripeSubscriptionId);
  const state = subscriptionState(sub, deps.prices);
  if (typeof state === 'string') return state;
  const payment = await firstPayment(deps.stripe, sub.id);
  return deps.data.applyStripeEvent(SERVICE, {
    eventId: backfillEventId(sub.id),
    ...state,
    ...(payment ? { payment } : {}),
  });
}
