/**
 * Club subscription pricing (owner decision, 2026-11-26): the one source for the
 * marketing site, the web Billing page, the plan records and Checkout's trial.
 * Amounts are USD cents; display strings are derived, never retyped.
 */
/**
 * Maximum people in a free hunting party, including the person who started it (docs/SPEC.md
 * "Free vs Club"). The app enforces it (@huntclub/core party rules); the site and the
 * legal copy state it.
 */
export const FREE_PARTY_MAX_MEMBERS = 3;

export const BILLING_INTERVALS = ['year', 'month'] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

const TRIAL_DAYS = 14;
const YEAR_CENTS = 10_000;
const MONTH_CENTS = 1_000;

/** "$100" from 10000 (whole dollars when exact). */
export function formatUsd(cents: number): string {
  const dollars = cents / 100;
  return `$${Number.isInteger(dollars) ? dollars : dollars.toFixed(2)}`;
}

/** Cents a yearly price saves against paying monthly for twelve months. */
const YEAR_SAVES_CENTS = 12 * MONTH_CENTS - YEAR_CENTS;
/** The same saving in months. */
const MONTHS_FREE = YEAR_SAVES_CENTS / MONTH_CENTS;

/** "14-day free trial, then $10/month. Cancel anytime before day 14 …" for one interval. */
const trialLine = (price: string) =>
  `${TRIAL_DAYS}-day free trial, then ${price}. Cancel anytime before day ${TRIAL_DAYS} and you won't be charged.`;

/** "$10/month from today. Cancel anytime; …": the same line for a Checkout without the trial. */
const paidLine = (price: string) =>
  `${price} from today. Cancel anytime and the plan runs to the end of the paid period.`;

export interface IntervalPricing {
  amountCents: number;
  /** "Yearly" / "Monthly". */
  label: string;
  /** "$100": the figure a price is set in, without its cycle (the interval). */
  amount: string;
  /** "$100/year". */
  price: string;
  /** Highlight shown next to the price ("2 months free"). */
  badge?: string;
  /** What this interval saves against monthly ("save $20"). */
  savings?: string;
  /** The free-trial line under this interval's price. */
  trial: string;
  /** The line under this interval's price when the club's free trial is used (no trial). */
  paid: string;
}

export const CLUB_PRICING: {
  currency: 'usd';
  trialDays: number;
  defaultInterval: BillingInterval;
  intervals: Record<BillingInterval, IntervalPricing>;
  cta: string;
  terms: string;
  /** Words for a club whose free trial is used (once per club and per creating account). */
  noTrial: { cta: string; terms: string };
} = {
  currency: 'usd',
  trialDays: TRIAL_DAYS,
  /** Pre-selected on the Billing page and the marketing site. */
  defaultInterval: 'year',
  intervals: {
    year: {
      amountCents: YEAR_CENTS,
      label: 'Yearly',
      amount: formatUsd(YEAR_CENTS),
      price: `${formatUsd(YEAR_CENTS)}/year`,
      badge: `${MONTHS_FREE} months free`,
      savings: `save ${formatUsd(YEAR_SAVES_CENTS)}`,
      trial: trialLine(`${formatUsd(YEAR_CENTS)}/year`),
      paid: paidLine(`${formatUsd(YEAR_CENTS)}/year`),
    },
    month: {
      amountCents: MONTH_CENTS,
      label: 'Monthly',
      amount: formatUsd(MONTH_CENTS),
      price: `${formatUsd(MONTH_CENTS)}/month`,
      trial: trialLine(`${formatUsd(MONTH_CENTS)}/month`),
      paid: paidLine(`${formatUsd(MONTH_CENTS)}/month`),
    },
  },
  /** Call to action for both intervals. */
  cta: `Start your ${TRIAL_DAYS}-day free trial`,
  /** The terms line under the call to action. */
  terms: `Then ${formatUsd(YEAR_CENTS)}/year or ${formatUsd(MONTH_CENTS)}/month. Cancel anytime before day ${TRIAL_DAYS} and you won't be charged.`,
  noTrial: {
    cta: 'Subscribe now',
    terms: `This club's free trial has been used (one per club and per account that creates clubs), so billing starts today: ${formatUsd(YEAR_CENTS)}/year or ${formatUsd(MONTH_CENTS)}/month.`,
  },
};
