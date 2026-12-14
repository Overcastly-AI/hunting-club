// Reading the Billing page in tests: open it over the sample club with its subscription changed,
// then read its strip, its notices and its two buttons (Pay and Manage).
import {
  CLUB_PRICING,
  RADIO_IS_FREE,
  REFUND_POLICY,
  TRIAL_ONCE,
  type Subscription,
} from '@huntclub/shared';
import { screen, within } from '@testing-library/react';
import { SUBSCRIPTION_STRIP } from '../pages/Billing';
import { renderSignedIn } from './app';
import { sampleData } from './fakeClubApi';
import { statCells } from './stats';

/** Billing over the sample club with its subscription changed (null: none yet). */
export async function billing(change: Partial<Subscription> | null, data = sampleData()) {
  const subscription = change === null ? null : { ...data.subscription!, ...change };
  const view = await renderSignedIn({ ...data, subscription }, '#/billing');
  await screen.findByRole('heading', { level: 1, name: 'Billing' });
  await screen.findByText(RADIO_IS_FREE);
  // The page has loaded once the subscription (or the offer) shows.
  await screen.findAllByText(/Status|No subscription yet\.|Payments are not open yet\./);
  return view;
}

/** The subscription strip's cells as "Label value". */
export const cells = () => statCells(SUBSCRIPTION_STRIP);

/** An Alert's title (the plan's facts may say the same word in their Status cell). */
export const bannerTitle = (title: string) =>
  screen.getAllByText(title).find((el) => el.getAttribute('data-slot') === 'alert-title');

/** The Pay button (Start the free trial), and Manage subscription; null when not shown. */
export const cta = () =>
  screen.queryByRole<HTMLButtonElement>('button', { name: CLUB_PRICING.cta });
export const manage = () => screen.queryByRole('button', { name: 'Manage subscription' });

/** Checkout without the trial: its own button and terms, and no line promises a free trial. */
export function expectNoTrialOffer() {
  expect(cta()).toBeNull();
  expect(screen.getByRole('button', { name: CLUB_PRICING.noTrial.cta })).toBeTruthy();
  expect(screen.getByText(CLUB_PRICING.noTrial.terms)).toBeTruthy();
  expect(screen.getByText(CLUB_PRICING.intervals.year.paid)).toBeTruthy();
  // Only the refund terms (the owner's words, on every Billing state) name the trial, and they
  // say beside it that it is once per club and per creating account.
  const offer = screen.getByRole('region', { name: 'Subscribe the club' });
  expect(within(offer).queryByText(/-day free trial|before day/i)).toBeNull();
  const matches = screen.queryAllByText(/-day free trial|before day/i);
  expect(matches.map((el) => el.textContent)).toEqual([REFUND_POLICY]);
  expect(screen.getByText(TRIAL_ONCE)).toBeTruthy();
}

/** The status line under Status (none on a paid plan). */
export const statusLine = () => document.querySelector('[data-slot="fact-hint"]');

/** The grace period line under Status, which only a past-due payment shows. */
export const grace = () =>
  [...document.querySelectorAll('[data-slot="fact-hint"]')].find((e) =>
    /Club features/.test(e.textContent ?? ''),
  ) ?? null;
