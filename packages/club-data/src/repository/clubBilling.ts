/**
 * The club's billing item (the subscription or complimentary plan it follows) and the rules every
 * writer of it shares: optimistic locking, which subscription the club follows, and retries.
 */
import {
  isCompPlan,
  isEntitledStatus,
  type StripeSubscription,
  StripeSubscriptionSchema,
  type Subscription,
  SubscriptionSchema,
  timestampSchema,
} from '@huntclub/shared';
import type { z } from 'zod';
import { type Ctx, get, type Item, NOT_EXISTS, type TxItem } from '../db';
import { ATTR, keys } from '../items';
import { fromItem } from './common';

/**
 * The club's billing item: the subscription the club follows (or its complimentary plan,
 * compPlans.ts), plus every Stripe subscription ever synced for the club (a club can end up with
 * two, e.g. Checkout completed twice, or a new subscription after the old one ended).
 */
export const ClubBillingSchema = SubscriptionSchema.extend({
  stripeSubscriptionIds: StripeSubscriptionSchema.shape.stripeSubscriptionId.array().optional(),
  /**
   * When an operator first gave the club a complimentary plan: a pilot club (product order item
   * 9), kept when a Stripe subscription follows, so "pilot to paid" can be counted for good.
   */
  compGrantedAt: timestampSchema.optional(),
});
export type ClubBilling = z.infer<typeof ClubBillingSchema>;

/** Every Stripe subscription id a club billing item refers to (older items list none). */
export const knownSubscriptionIds = (billing: ClubBilling): string[] => [
  ...new Set(
    [billing.stripeSubscriptionId, ...(billing.stripeSubscriptionIds ?? [])].filter(
      (id) => id !== undefined,
    ),
  ),
];

/** Counter on the club billing item, bumped by every write (optimistic locking). */
const VERSION = 'billingVersion';

/** The club's billing item as stored, and its version (0: none, or written before the counter). */
export async function readClubBilling(
  ctx: Ctx,
  clubId: string,
): Promise<{ billing: ClubBilling | undefined; version: number }> {
  const item = await get(ctx, keys.subscription(clubId));
  return {
    billing: item && fromItem(ClubBillingSchema, item),
    version: Number(item?.[VERSION] ?? 0),
  };
}

/**
 * The transaction item that writes the club's billing item as `next`, only if it is unchanged
 * since it was read at `version` (none: only if there is still none), so two writers racing for
 * one club (a Stripe event, a grant, the comp-plans sweep) can't lose a write.
 */
export function putClubBilling(
  clubId: string,
  next: ClubBilling,
  read: { billing: ClubBilling | undefined; version: number },
): TxItem {
  return {
    put: { ...keys.subscription(clubId), ...next, [VERSION]: read.version + 1 },
    // Items written before the version counter have none (version 0).
    condition: read.billing
      ? `${VERSION} = :seen OR (attribute_not_exists(${VERSION}) AND :seen = :zero)`
      : NOT_EXISTS,
    ...(read.billing ? { values: { ':seen': read.version, ':zero': 0 } } : {}),
  };
}

/** An operator's complimentary plan that has not ended (compPlans.ts): a Stripe event never ends it. */
export const isOpenCompPlan = (billing: ClubBilling | undefined): billing is ClubBilling =>
  billing !== undefined && isCompPlan(billing) && isEntitledStatus(billing.status);

/** How far a subscription unlocks club features: paying or trialing, in grace, or not. */
const strength = (s: Subscription) =>
  !isEntitledStatus(s.status) ? 0 : s.status === 'past_due' ? 1 : 2;

/**
 * Which of a club's subscriptions its billing state follows. The followed one stays
 * while nothing unlocks more (no flapping between two live subscriptions); otherwise
 * the strongest, then the one paid through latest. With none entitled, the club
 * follows the subscription that changed last (e.g. a new Checkout not yet paid).
 */
export function chooseClubSubscription(
  followedId: string | undefined,
  changed: StripeSubscription,
  all: readonly StripeSubscription[],
): StripeSubscription {
  const best = Math.max(...all.map(strength));
  if (best === 0) return changed;
  const followed = all.find((s) => s.stripeSubscriptionId === followedId);
  if (followed && strength(followed) === best) return followed;
  const paid = (s: Subscription) => (s.paidThrough ? Date.parse(s.paidThrough) : 0);
  return all.filter((s) => strength(s) === best).reduce((a, b) => (paid(b) > paid(a) ? b : a));
}

/** An item's key as one string (the events a transaction found already written). */
export const keyOf = (item: Item) => JSON.stringify([item[ATTR.PK], item[ATTR.SK]]);

/** Retries when another write for the same club committed between our read and write. */
export const MAX_BILLING_ATTEMPTS = 5;
