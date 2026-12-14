// The Billing page's states (docs/SPEC.md billing): a paid plan, the trial, a payment overdue,
// no plan, a pilot's complimentary plan, and what every state shows. Its placeholder:
// billingPlaceholder.test.tsx; Checkout, the portal and the terms: billingCheckout.test.tsx.
import {
  CLUB_PRICING,
  DAY_MS,
  ENTITLEMENT_GRACE_DAYS,
  RADIO_IS_FREE,
  SUBSCRIPTION_STATUS_LABELS,
  type Subscription,
} from '@huntclub/shared';
import { screen, within } from '@testing-library/react';
import { planLabel } from '../billingStatus';
import { formatDate } from '../format';
import { COMP_PLAN } from '../pages/billingCopy';
import {
  FEATURES_OFF_LINE,
  GRACE_LINE,
  NO_INVOICES,
  SUBSCRIPTION_STRIP,
  TRIAL_LINE,
} from '../pages/Billing';
import { renderSignedIn, signInAt } from '../testing/app';
import {
  bannerTitle,
  billing,
  cells,
  cta,
  expectNoTrialOffer,
  grace,
  manage,
  statusLine,
} from '../testing/billing';
import { iso } from '../testing/clock';
import { sampleData } from '../testing/fakeClubApi';
import { statCells, statGrid } from '../testing/stats';

describe('Billing states: a paid plan', () => {
  it('active: three cells (status, plan name and price, renewal), with Manage and no payment form', async () => {
    await billing({ interval: 'year' });
    const yearly = CLUB_PRICING.intervals.year;
    expect(await cells()).toEqual([
      'StatusActive',
      `PlanClub${yearly.amount} / year`,
      'Renews onAugust 1, 2027',
    ]);
    expect(screen.queryAllByText(/grace period/i)).toHaveLength(0);
    expect(statusLine()).toBeNull();
    expect(manage()).toBeTruthy();
    expect(cta()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('active, monthly: the price and cycle under the plan name', async () => {
    await billing({ status: 'active', interval: 'month' });
    expect((await cells())[1]).toBe(`PlanClub${CLUB_PRICING.intervals.month.amount} / month`);
  });

  it('active, synced before the cycle was recorded: both prices, never none', async () => {
    // The sample subscription, like the dev club's, has no interval.
    expect(sampleData().subscription!.interval).toBeUndefined();
    await billing({ status: 'active' });
    const { year, month } = CLUB_PRICING.intervals;
    expect((await cells())[1]).toBe(`PlanClub${year.amount} / year or ${month.amount} / month`);
  });

  it('set not to renew: when it ends', async () => {
    await billing({ cancelAtPeriodEnd: true });
    expect(bannerTitle('Set not to renew')).toBeTruthy();
    expect(await cells()).toContain('Ends onAugust 1, 2027');
    expect(grace()).toBeNull();
  });
});

describe('Billing states: the trial, and a payment overdue', () => {
  it('trial ending soon: a warning with the days left', async () => {
    await billing({ status: 'trialing', paidThrough: iso(Date.now() + 2 * DAY_MS) });
    expect(bannerTitle('The free trial ends in 2 days')).toBeTruthy();
    expect((await cells())[0]).toBe(`StatusEnding${TRIAL_LINE}`);
    expect((await cells())[2]).toMatch(/^Free trial ends/);
    expect(grace()).toBeNull();
    expect(cta()).toBeNull();
  });

  it('payment overdue: the grace period under Status and in the notice, and Manage only', async () => {
    const paidThrough = Date.now() - 2 * DAY_MS;
    await billing({ status: 'past_due', paidThrough: iso(paidThrough) });
    expect(bannerTitle(SUBSCRIPTION_STATUS_LABELS.past_due)).toBeTruthy();
    expect(
      screen.getByText(
        new RegExp(
          `Update the card under Manage subscription. Club features stay on for ${ENTITLEMENT_GRACE_DAYS} days after the paid period`,
        ),
      ),
    ).toBeTruthy();
    const until = formatDate(iso(paidThrough + ENTITLEMENT_GRACE_DAYS * DAY_MS));
    const line = grace()!;
    expect(line.textContent).toBe(`${GRACE_LINE} ${until}`);
    expect((await cells())[0]).toBe(
      `Status${SUBSCRIPTION_STATUS_LABELS.past_due}${line.textContent}`,
    );
    expect(await cells()).toHaveLength(3);
    expect((await cells())[2]).toMatch(/^Payment was due/);
    expect(manage()).toBeTruthy();
    expect(cta()).toBeNull();
  });
});

describe('Billing states: no plan', () => {
  it('canceled: says club features need a subscription, and subscribing has no second trial', async () => {
    await billing(
      { status: 'canceled', paidThrough: iso(Date.now() - 20 * DAY_MS) },
      { ...sampleData(), trialAvailable: false },
    );
    expect(bannerTitle(SUBSCRIPTION_STATUS_LABELS.canceled)).toBeTruthy();
    expect(screen.getByText(/Club features need a subscription/)).toBeTruthy();
    expectNoTrialOffer();
  });

  it("none yet, but the creator's trial is used: no trial words anywhere", async () => {
    await billing(null, { ...sampleData(), trialAvailable: false });
    expect(screen.getByText(`${CLUB_PRICING.noTrial.cta} below.`, { exact: false })).toBeTruthy();
    expectNoTrialOffer();
  });

  it('none yet: the trial, with no Manage', async () => {
    await billing(null);
    expect(screen.getByText('No subscription yet.')).toBeTruthy();
    expect(cta()).toBeTruthy();
    expect(manage()).toBeNull();
  });

  it('no plans on sale: says payments are not open', async () => {
    await billing(null, { ...sampleData(), plans: [] });
    expect(screen.getByText('Payments are not open yet.')).toBeTruthy();
    expect(cta()).toBeNull();
  });

  it('payment overdue past the grace period: says club features are off', async () => {
    await billing({ status: 'past_due', paidThrough: iso(Date.now() - 30 * DAY_MS) });
    expect(grace()!.textContent).toBe(FEATURES_OFF_LINE);
    expect(screen.getByText(/Club features are off until a payment goes through/)).toBeTruthy();
  });
});

describe('Billing on every state', () => {
  it('lists invoices, with an empty state until payments are set up', async () => {
    for (const change of [{}, { status: 'past_due' as const }, null]) {
      const view = await billing(change);
      const section = screen
        .getByRole('heading', { level: 2, name: 'Invoices' })
        .closest('section')!;
      expect(
        within(section).getByRole('heading', { level: 3, name: NO_INVOICES.title }),
      ).toBeTruthy();
      expect(within(section).getByText(NO_INVOICES.line)).toBeTruthy();
      expect(section.querySelector('[data-slot="empty-media"] svg')).toBeTruthy();
      view.unmount();
    }
  });

  it('every state says the mesh keeps working', async () => {
    for (const change of [{}, { status: 'past_due' as const }, null]) {
      const view = await billing(change);
      expect(screen.getByText(RADIO_IS_FREE)).toBeTruthy();
      view.unmount();
    }
  });
});

describe('Billing on a pilot plan (complimentary)', () => {
  const lastDay = iso(Date.now() + 60 * DAY_MS);
  const comp = { source: 'comp', interval: undefined, stripeCustomerId: undefined } as const;

  it('says Complimentary until its last day, with no price, card or Manage', async () => {
    await billing({ ...comp, status: 'active', paidThrough: lastDay });
    expect(await cells()).toEqual([
      'StatusActive',
      `PlanClub${COMP_PLAN.price}`,
      `${COMP_PLAN.until}${formatDate(lastDay)}`,
    ]);
    expect(screen.getByText(COMP_PLAN.note)).toBeTruthy();
    expect(manage()).toBeNull();
    expect(cta()).toBeNull();
    expect(screen.queryByText(new RegExp(CLUB_PRICING.intervals.year.amount))).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(RADIO_IS_FREE)).toBeTruthy();
  });

  it('lapses like any plan once ended: club features need a subscription', async () => {
    await billing(
      { ...comp, status: 'canceled', paidThrough: iso(Date.now() - DAY_MS) },
      { ...sampleData(), trialAvailable: false },
    );
    expect(bannerTitle(SUBSCRIPTION_STATUS_LABELS.canceled)).toBeTruthy();
    expect((await cells())[2]).toBe(`Ends on${formatDate(iso(Date.now() - DAY_MS))}`);
    // Never paid through Stripe: nothing to manage there, and subscribing is the way on.
    expect(manage()).toBeNull();
    expectNoTrialOffer();
  });
});

describe('Billing after signing in', () => {
  it('shows the plan, price and renewal date, the grace period, and no payment button', async () => {
    const data = sampleData();
    await signInAt('#/billing', {
      ...data,
      subscription: { ...data.subscription!, interval: 'year' },
    });
    // The shell's club block shows the same status pill: read the Billing strip's own.
    const strip = within(await statGrid(SUBSCRIPTION_STRIP));
    expect(strip.getByText(SUBSCRIPTION_STATUS_LABELS.active)).toBeTruthy();
    const yearly = CLUB_PRICING.intervals.year;
    expect(strip.getByText('Club')).toBeTruthy();
    expect(document.querySelector('[data-slot="plan-price"]')?.textContent).toBe(
      `${yearly.amount} / year`,
    );
    expect(strip.getByText('Renews on')).toBeTruthy();
    expect(strip.getByText('August 1, 2027')).toBeTruthy();
    // The grace period is said only once a payment is past due.
    expect(screen.queryByText(/grace period/i)).toBeNull();
    expect(screen.queryByRole('button', { name: CLUB_PRICING.cta })).toBeNull();
  });

  it.each([
    ['a free trial', { status: 'trialing' as const }, 'Free trial ends'],
    ['a plan set to end', { cancelAtPeriodEnd: true }, 'Ends on'],
  ])('dates %s', async (_name, change, label) => {
    const data = sampleData();
    await signInAt('#/billing', { ...data, subscription: { ...data.subscription!, ...change } });
    const strip = within(await statGrid(SUBSCRIPTION_STRIP));
    expect(strip.getByText(label)).toBeTruthy();
    expect(screen.queryByText('Renews on')).toBeNull();
  });
});

describe("the plan's price and cycle (planLabel)", () => {
  const sub = (over: Partial<Subscription>): Subscription => ({
    ...sampleData().subscription!,
    ...over,
  });
  const plans = sampleData().plans;

  const { year, month } = CLUB_PRICING.intervals;

  it('names the plan, with its price and cycle from CLUB_PRICING', () => {
    expect(planLabel(sub({ interval: 'month' }), plans)).toEqual({
      value: 'Club',
      prices: [{ amount: month.amount, per: 'month' }],
    });
    expect(planLabel(sub({ interval: 'year' }), plans).prices).toEqual([
      { amount: year.amount, per: 'year' },
    ]);
  });

  it('shows both prices, the default first, while the cycle is not known', () => {
    const { interval: _none, ...rest } = sub({});
    expect(planLabel(rest as Subscription, plans)).toMatchObject({
      value: 'Club',
      prices: [
        { amount: year.amount, per: 'year' },
        { amount: month.amount, per: 'month' },
      ],
    });
  });

  it('shows it in the Billing strip', async () => {
    const data = sampleData();
    await renderSignedIn(
      {
        ...data,
        subscription: sub({
          status: 'trialing',
          interval: 'month',
          paidThrough: new Date(Date.now() + 10 * DAY_MS).toISOString(),
        }),
      },
      '#/billing',
    );
    const cells = await statCells(SUBSCRIPTION_STRIP);
    expect(cells).toContain(`PlanClub${CLUB_PRICING.intervals.month.amount} / month`);
    // The free trial is said under Status, in the line the card holds in every state.
    expect(cells[0]).toBe(`StatusTrialOn the ${CLUB_PRICING.trialDays}-day free trial`);
  });
});
