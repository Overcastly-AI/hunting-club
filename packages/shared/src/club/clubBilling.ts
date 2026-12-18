// Club plans, subscriptions and Stripe payments and events as zod schemas (club.ts).

import { z } from 'zod';
import { BILLING_INTERVALS } from '../pricing';
import { SubscriptionSourceSchema, SubscriptionStatusSchema } from '../enumSchemas';
import {
  idSchema,
  planIdSchema,
  stripeEventIdSchema,
  timestampSchema,
  trimmedText,
} from '../fields';

import { timestamps } from './clubRecord';

// Plans ------------------------------------------------------------------------

export const billingIntervalSchema = z.enum(BILLING_INTERVALS);

export const PlanSchema = z.object({
  id: planIdSchema,
  name: trimmedText(60),
  /** Maximum admins + members (guests don't count). Absent = unlimited. */
  memberLimit: z.number().int().positive().optional(),
  /** Price per billing interval, in USD cents (CLUB_PRICING). Absent on plans stored before pricing. */
  prices: z.partialRecord(billingIntervalSchema, z.number().int().positive()).optional(),
  active: z.boolean(),
  ...timestamps,
});

export type Plan = z.infer<typeof PlanSchema>;

export const PlanPutSchema = PlanSchema.omit({ createdAt: true, updatedAt: true }).strict();

export type PlanPut = z.input<typeof PlanPutSchema>;

// Subscriptions and Stripe events --------------------------------------------------

/** Stripe's cancellation_details.reason values (an unknown one is left out). */
export const STRIPE_CANCEL_REASONS = [
  'cancellation_requested',
  'payment_disputed',
  'payment_failed',
] as const;

/** A Stripe subscription's own ids: every Stripe subscription has them; a complimentary plan none. */
const stripeIds = {
  stripeCustomerId: z.string().min(1).max(255),
  stripeSubscriptionId: z.string().min(1).max(255),
};

const subscriptionFields = {
  clubId: idSchema,
  planId: planIdSchema,
  status: SubscriptionStatusSchema,
  paidThrough: timestampSchema.optional(),
  /** How often it bills (the Stripe price's interval). Absent on records synced before. */
  interval: billingIntervalSchema.optional(),
  /** Set to end at paidThrough instead of renewing (canceled in the portal). */
  cancelAtPeriodEnd: z.boolean().optional(),
  /**
   * Stripe's livemode: false for a test-mode subscription (an internal club, never counted in
   * metrics: club-data isInternalClub). Absent on records synced before.
   */
  livemode: z.boolean().optional(),
  // Lifecycle (product order item 4), from Stripe; only the webhook writes them. Absent on
  // records synced before, until the backfill (infra/README.md) fills them.
  /** When its free trial began (Stripe's trial_start). */
  trialStartedAt: timestampSchema.optional(),
  /** When its free trial ends or ended (Stripe's trial_end). */
  trialEndsAt: timestampSchema.optional(),
  /** When it was canceled (Stripe's canceled_at: asked for, or ended by Stripe). */
  canceledAt: timestampSchema.optional(),
  /** Stripe's cancellation_details.reason, where Stripe gives one. */
  cancelReason: z.enum(STRIPE_CANCEL_REASONS).optional(),
};

/**
 * A club's plan as admins read it: a Stripe subscription, or a complimentary plan (`source` comp,
 * product order item 9) an operator granted, with no Stripe ids, no interval and no payments:
 * club_standard, active, paid through the grant's last day, then canceled by the comp-plans
 * sweep, so the entitlement and its lapse are a Stripe plan's.
 */
export const SubscriptionSchema = z.object({
  ...subscriptionFields,
  stripeCustomerId: stripeIds.stripeCustomerId.optional(),
  stripeSubscriptionId: stripeIds.stripeSubscriptionId.optional(),
  /** Where the plan comes from (absent: Stripe). */
  source: SubscriptionSourceSchema.optional(),
  /** Its first successful payment (an invoice paid with money): set once, never moved. */
  firstPaidAt: timestampSchema.optional(),
  ...timestamps,
});

export type Subscription = z.infer<typeof SubscriptionSchema>;

/** One Stripe subscription as the webhook stores it: its ids always there. */
export const StripeSubscriptionSchema = SubscriptionSchema.extend(stripeIds);

export type StripeSubscription = z.infer<typeof StripeSubscriptionSchema>;

/**
 * The invoice a Stripe event is about (invoice.paid with money taken, invoice.payment_failed).
 * `renewal`: Stripe billed it for a new period (billing_reason subscription_cycle).
 */
export const StripePaymentSchema = z.strictObject({
  invoiceId: z.string().min(1).max(255),
  outcome: z.enum(['paid', 'failed']),
  /** When it was paid, or when the failed attempt was reported. */
  at: timestampSchema,
  renewal: z.boolean(),
  /** Stripe's attempt_count: which try at the invoice this was. */
  attempt: z.number().int().min(0),
});

export type StripePayment = z.infer<typeof StripePaymentSchema>;

/**
 * One verified Stripe webhook event, reduced to the subscription it syncs, and the payment it
 * reports, if any (firstPaidAt comes from the first paid one, in club-data).
 */
export const StripeEventApplySchema = z.strictObject({
  eventId: stripeEventIdSchema,
  ...stripeIds,
  ...subscriptionFields,
  payment: StripePaymentSchema.optional(),
});

export type StripeEventApply = z.input<typeof StripeEventApplySchema>;

export const StripeEventSchema = z.object({
  eventId: stripeEventIdSchema,
  processedAt: timestampSchema,
});

export type StripeEvent = z.infer<typeof StripeEventSchema>;
