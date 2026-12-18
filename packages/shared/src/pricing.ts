/**
 * Club subscription pricing (owner decision, 2026-11-26): the one source for the
 * marketing site, the web Billing page, the plan records and Checkout's trial.
 * Amounts are USD cents; display strings are derived, never retyped.
 */
import { ADMIN_PAGES, SUPPORT_EMAIL } from './app';
import { ASK_FOR_A_HAND } from './copy/appWords';

/**
 * Maximum people in a free hunting party, including the person who started it (docs/SPEC.md
 * "Free vs Club"). The app enforces it (@huntclub/core party rules); the site and the
 * legal copy state it.
 */
export const FREE_PARTY_MAX_MEMBERS = 3;

/** The one club plan's id (plan records, Stripe Price config, complimentary plans, fixtures). */
export const CLUB_STANDARD_PLAN_ID = 'club_standard';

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

/**
 * Whether a club can buy a plan yet: false while Stripe is in test mode. The one switch for every
 * place that offers or promises the trial ahead of the admin's Billing page (the marketing site's
 * club call to action, trial and terms lines); Billing itself goes by the plans the club API has.
 */
export const CLUB_BILLING: { open: boolean; notOpen: string } = {
  open: false,
  /** Said in place of a trial or its terms while billing is not open. */
  notOpen: 'Club billing is not open yet.',
};

/** A trial promise or its terms while club billing is open, else the one "not open yet" line. */
export const whileClubBillingOpen = (promise: string, isOpen = CLUB_BILLING.open) =>
  isOpen ? promise : CLUB_BILLING.notOpen;

/**
 * Everything over the radio is free, whatever a club pays (CLAUDE.md: never paywall mesh or
 * safety features): the one line for the site and the web Billing page.
 */
export const RADIO_IS_FREE = 'Everything that works over the radio is free, always.';

/**
 * What happens when a club stops paying, in docs/SPEC.md's words ("When a subscription lapses"):
 * the site's Clubs and Pricing pages.
 */
export const CLUB_LAPSE = `The mesh, chat, ${ASK_FOR_A_HAND} and overdue alerts keep working. Club features freeze until the club renews: no property, zone or stand edits, no new invites, no board and no new map packs.`;

/** Days after an annual charge in which it is refunded in full (owner decision, 2026-12-12). */
const REFUND_DAYS = 14;

/** Where an admin cancels or asks for a refund: the web admin's Billing page. */
const BILLING_PAGE = `the ${ADMIN_PAGES.billing} page`;

/**
 * Club plans' trial, renewal and refund terms, word for word (owner decision, 2026-12-12): the
 * Terms and the web Billing page. Monthly plans have no refund terms of their own beyond this.
 */
export const REFUND_POLICY = `Club plans start with a ${TRIAL_DAYS}-day free trial. If you cancel during the trial, you won't be charged. Annual plans renew automatically each year until canceled. If you request a refund within ${REFUND_DAYS} days of an annual charge, we'll refund it in full. After ${REFUND_DAYS} days, payments are non-refundable, and we don't give partial or prorated refunds. To cancel or request a refund, use ${BILLING_PAGE} or email ${SUPPORT_EMAIL}.`;

/** The free trial is once per club and per account that creates clubs (club-data claimTrial). */
export const TRIAL_ONCE =
  'The free trial is given once per club and once per account that creates clubs.';

/** The short refund line at Stripe Checkout (the full terms are on Billing and in the Terms). */
export const CHECKOUT_REFUND_LINE = `Annual charges are refunded in full if you ask within ${REFUND_DAYS} days; otherwise payments are non-refundable.`;

const RENEWS_EVERY: Record<BillingInterval, string> = { year: 'each year', month: 'each month' };

/**
 * The auto-renewal disclosure shown before payment (owner decision, 2026-12-12): the price, that
 * it renews automatically, and how to cancel. On web Billing next to the button, and at Checkout.
 */
export function renewalDisclosure(interval: BillingInterval, trial: boolean): string {
  const { price } = CLUB_PRICING.intervals[interval];
  const charge = trial
    ? `After the ${TRIAL_DAYS}-day free trial, the club plan is ${price}`
    : `The club plan is ${price}, charged today,`;
  return `${charge} and renews automatically ${RENEWS_EVERY[interval]} until you cancel. Cancel anytime on ${BILLING_PAGE} or by emailing ${SUPPORT_EMAIL}.`;
}

/** Stripe Checkout's line above its pay button: the renewal disclosure and the refund line. */
export const checkoutSubmitMessage = (interval: BillingInterval, trial: boolean) =>
  `${renewalDisclosure(interval, trial)} ${CHECKOUT_REFUND_LINE}`;
