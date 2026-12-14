// Paying for the club on Billing: the terms beside the button, the free trial and Checkout, a
// Checkout refused or still open, Stripe's portal, and the plans before there is a club.
import {
  BILLING_AGREEMENT,
  CLUB_PRICING,
  ClubApiRequestError,
  LEGAL_DOCS,
  LEGAL_PATHS,
  REFUND_POLICY,
  renewalDisclosure,
  sentenceText,
} from '@huntclub/shared';
import { CHECKOUT_CONFIRMING, CHECKOUT_OPEN_MINUTES } from '@huntclub/shared/checkoutOpen';
import type { MemoryClubData } from '@huntclub/shared/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import * as navigate from '../navigate';
import { REDIRECT_ERRORS } from '../pages/billingCheckout';
import { servicesFor, signInAt } from '../testing/app';
import { billing, cta } from '../testing/billing';
import { iso } from '../testing/clock';
import { fakeClubClient, sampleData } from '../testing/fakeClubApi';

describe('Billing legal terms (M4)', () => {
  it('shows the refund terms with Terms and Privacy Policy links on every state', async () => {
    await billing({ status: 'active' });
    const refunds = screen.getByRole('region', { name: 'Refunds' });
    expect(within(refunds).getByText(REFUND_POLICY)).toBeTruthy();
    for (const [id, doc] of Object.entries(LEGAL_DOCS)) {
      expect(within(refunds).getByRole('link', { name: doc.title }).getAttribute('href')).toBe(
        LEGAL_PATHS[id as keyof typeof LEGAL_PATHS],
      );
    }
  });

  it('discloses the price, renewal and how to cancel, and the agreement, next to the button', async () => {
    await billing(null);
    const offer = screen.getByRole('region', { name: 'Subscribe the club' });
    expect(
      within(offer).getByText(renewalDisclosure(CLUB_PRICING.defaultInterval, true)),
    ).toBeTruthy();
    const agreement = within(offer).getByText(
      (_, el) => el?.textContent === sentenceText(BILLING_AGREEMENT),
    );
    expect(within(agreement).getByRole('link', { name: LEGAL_DOCS.terms.title })).toBeTruthy();
    expect(within(agreement).getByRole('link', { name: LEGAL_DOCS.privacy.title })).toBeTruthy();
  });
});

describe('a Checkout started elsewhere and still open (web admin audit 2026-12-14)', () => {
  it('opens on "Confirming payment…" with Pay off, so the club is never charged twice', async () => {
    await billing(null, { ...sampleData(), checkoutStartedAt: new Date().toISOString() });
    expect(await screen.findByText(CHECKOUT_CONFIRMING.title)).toBeTruthy();
    expect(cta()!.disabled).toBe(true);
  });

  it('one that has closed (never paid) leaves Pay on', async () => {
    const closed = Date.now() - CHECKOUT_OPEN_MINUTES * 60_000;
    await billing(null, { ...sampleData(), checkoutStartedAt: iso(closed) });
    expect(cta()!.disabled).toBe(false);
    expect(screen.queryByText(CHECKOUT_CONFIRMING.title)).toBeNull();
  });
});

it('offers the free trial, yearly by default or monthly, and sends the choice to Checkout', async () => {
  const goTo = vi.spyOn(navigate, 'navigateTo').mockImplementation(() => undefined);
  const open = async () => {
    const view = await signInAt('#/billing', { ...sampleData(), subscription: null });
    expect(await screen.findByText('No subscription yet.')).toBeTruthy();
    return view;
  };
  const first = await open();
  const yearly = screen.getByRole('radio', { name: /Yearly: \$100\/year · 2 months free/ });
  expect(yearly.getAttribute('aria-checked')).toBe('true');
  expect(screen.getByRole('radio', { name: /Monthly: \$10\/month/ })).toBeTruthy();
  expect(
    screen.getByText(
      "Then $100/year or $10/month. Cancel anytime before day 14 and you won't be charged.",
    ),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Start your 14-day free trial' }));
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
  expect(goTo.mock.calls[0]![0]).toMatch(/cs_test_club_standard_year_/);
  first.unmount();

  await open();
  fireEvent.click(screen.getByRole('radio', { name: /Monthly/ }));
  fireEvent.click(screen.getByRole('button', { name: CLUB_PRICING.cta }));
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledTimes(2));
  expect(goTo.mock.calls[1]![0]).toMatch(/cs_test_club_standard_month_/);
  goTo.mockRestore();
});

it("opens Stripe's portal from Manage subscription, or says payments aren't set up", async () => {
  const navigateTo = vi.spyOn(navigate, 'navigateTo').mockImplementation(() => undefined);
  const { unmount } = await signInAt('#/billing');
  fireEvent.click(await screen.findByRole('button', { name: 'Manage subscription' }));
  await vi.waitFor(() =>
    expect(navigateTo).toHaveBeenCalledWith('https://billing.stripe.com/p/session/cus_sample'),
  );
  unmount();
  await signInAt('#/billing', { ...sampleData(), paymentsConfigured: false });
  fireEvent.click(await screen.findByRole('button', { name: 'Manage subscription' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/Payments aren't set up yet/);
});

describe('a refused Checkout', () => {
  it('says the club already has a subscription when Checkout is refused, with Manage subscription', async () => {
    const client = fakeClubClient({ ...sampleData(), subscription: null });
    // Subscribed since the page loaded (another tab): the club API refuses a second one.
    vi.spyOn(client, 'startCheckout').mockRejectedValue(new ClubApiRequestError('conflict', 409));
    await signInAt('#/billing', undefined, servicesFor(client));
    fireEvent.click(await screen.findByRole('button', { name: CLUB_PRICING.cta }));
    expect((await screen.findByRole('alert')).textContent).toBe(REDIRECT_ERRORS.subscribed);
    expect(screen.queryByText(REDIRECT_ERRORS.failed)).toBeNull();
    expect(screen.getByRole('button', { name: 'Manage subscription' })).toBeTruthy();
  });

  it('says a payment is under way when Checkout is refused for one still open, with Pay off until Stripe confirms', async () => {
    const data: MemoryClubData = { ...sampleData(), subscription: null };
    const client = fakeClubClient(data);
    // Started a moment ago (another tab, a back button): the club API refuses a second one.
    vi.spyOn(client, 'startCheckout').mockRejectedValue(
      new ClubApiRequestError('checkout_open', 409),
    );
    await signInAt('#/billing', undefined, servicesFor(client));
    fireEvent.click(await screen.findByRole('button', { name: CLUB_PRICING.cta }));
    expect(await screen.findByText(CHECKOUT_CONFIRMING.title)).toBeTruthy();
    expect(screen.getByText(REDIRECT_ERRORS.open)).toBeTruthy();
    expect(screen.queryByText(REDIRECT_ERRORS.failed)).toBeNull();
    const pay = screen.getByRole<HTMLButtonElement>('button', { name: CLUB_PRICING.cta });
    expect(pay.disabled).toBe(true);
    // Stripe confirms: the next check (the tab back in focus) shows the plan, and no Pay.
    data.subscription = sampleData().subscription;
    fireEvent.focus(window);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: CLUB_PRICING.cta })).toBeNull(),
    );
    expect(screen.queryByText(CHECKOUT_CONFIRMING.title)).toBeNull();
  });
});

describe('before the club has a plan', () => {
  it('shows the plans before there is a club, with the way to start the trial', async () => {
    await signInAt('#/billing', { ...sampleData(), club: null });
    const plans = await screen.findByRole('list', { name: 'Prices' });
    for (const { label, price } of Object.values(CLUB_PRICING.intervals)) {
      expect(plans.textContent).toContain(label);
      expect(plans.textContent).toContain(price);
    }
    expect(screen.getByText(CLUB_PRICING.terms)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Create your club' }).getAttribute('href')).toBe(
      '#/club',
    );
    expect(screen.getByText(/then start the free trial here/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: CLUB_PRICING.cta })).toBeNull();
  });

  it('lays out each billing choice as a row of one list', async () => {
    await signInAt('#/billing', { ...sampleData(), subscription: null });
    const yearly = await screen.findByRole('radio', { name: /Yearly/ });
    const group = yearly.closest('[role="radiogroup"]') as HTMLElement;
    expect(group.getAttribute('aria-labelledby')).toBeTruthy();
    expect(within(group).getAllByRole('radio')).toHaveLength(2);
  });

  it("says payments aren't set up while Stripe prices are unset", async () => {
    await signInAt('#/billing', { ...sampleData(), subscription: null, paymentsConfigured: false });
    fireEvent.click(await screen.findByRole('button', { name: CLUB_PRICING.cta }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Payments aren't set up yet/);
  });
});
