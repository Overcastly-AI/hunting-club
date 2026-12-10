import { CLUB_STANDARD_PLAN_ID } from '@huntclub/club-data';
import type { StripePrices } from '@huntclub/shared';

/** Stripe Price ids per plan and interval for tests (Checkout and the webhook share them). */
export const TEST_STRIPE_PRICES = {
  [CLUB_STANDARD_PLAN_ID]: { year: 'price_test_year', month: 'price_test_month' },
} as const satisfies StripePrices;

/** A subscription item on a test price (the webhook takes the plan from it). */
export const testSubscriptionItem = (priceId: string, currentPeriodEnd: number) => ({
  current_period_end: currentPeriodEnd,
  price: { id: priceId },
});
