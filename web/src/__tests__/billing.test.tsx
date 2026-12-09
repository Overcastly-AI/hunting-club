import {
  CLUB_PRICING,
  DAY_MS,
  ENTITLEMENT_GRACE_DAYS,
  SUBSCRIPTION_STATUS_LABELS,
  type Subscription,
} from '@huntclub/shared';
import { render, screen, within } from '@testing-library/react';
import { formatDate } from '../format';
import { continueLoadingRun, Loading } from '../components/Loading';
import {
  FEATURES_OFF_LINE,
  GRACE_LINE,
  MESH_STAYS_FREE,
  NO_INVOICES,
  SUBSCRIPTION_STRIP,
  TRIAL_LINE,
} from '../pages/Billing';
import { STEADY_ATTRIBUTE } from '../components/shapes';
import { BILLING_GRID, BILLING_PLACE } from '../shell/layout';
import { steadyFrames } from '../testing/steady';
import { renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';
import { statCells } from '../testing/stats';

const iso = (ms: number) => new Date(ms).toISOString();

/** Billing over the sample club with its subscription changed (null: none yet). */
async function billing(change: Partial<Subscription> | null, data = sampleData()) {
  const subscription = change === null ? null : { ...data.subscription!, ...change };
  const view = await renderSignedIn({ ...data, subscription }, '#/billing');
  await screen.findByRole('heading', { level: 1, name: 'Billing' });
  await screen.findByText(MESH_STAYS_FREE);
  // The page has loaded once the subscription (or the offer) shows.
  await screen.findAllByText(/Status|No subscription yet\.|Payments are not open yet\./);
  return view;
}

/** The subscription strip's cells as "Label value". */
const cells = () => statCells(SUBSCRIPTION_STRIP);

/** An Alert's title (the plan's facts may say the same word in their Status cell). */
const bannerTitle = (title: string) =>
  screen.getAllByText(title).find((el) => el.getAttribute('data-slot') === 'alert-title');

const cta = () => screen.queryByRole('button', { name: CLUB_PRICING.cta });
const manage = () => screen.queryByRole('button', { name: 'Manage subscription' });

/** Checkout without the trial: its own button and terms, and no line promises a free trial. */
function expectNoTrialOffer() {
  expect(cta()).toBeNull();
  expect(screen.getByRole('button', { name: CLUB_PRICING.noTrial.cta })).toBeTruthy();
  expect(screen.getByText(CLUB_PRICING.noTrial.terms)).toBeTruthy();
  expect(screen.getByText(CLUB_PRICING.intervals.year.paid)).toBeTruthy();
  expect(screen.queryByText(/-day free trial|before day/i)).toBeNull();
}

/** The status line under Status, held (empty) on a paid plan. */
const statusLine = () => document.querySelector('[data-slot="fact-hint"]')!.textContent;

/** The grace period line under Status, which only a past-due payment shows. */
const grace = () =>
  [...document.querySelectorAll('[data-slot="fact-hint"]')].find((e) =>
    /Club features/.test(e.textContent ?? ''),
  ) ?? null;

describe('Billing states', () => {
  it('active: three cells (status, plan name and price, renewal), with Manage and no payment form', async () => {
    await billing({ interval: 'year' });
    const yearly = CLUB_PRICING.intervals.year;
    expect(await cells()).toEqual([
      'StatusActive',
      `PlanClub${yearly.amount} / year`,
      'Renews onAugust 1, 2027',
    ]);
    expect(screen.queryAllByText(/grace period/i)).toHaveLength(0);
    expect(statusLine()).toBe('');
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

  it('trial ending soon: a warning with the days left', async () => {
    await billing({ status: 'trialing', paidThrough: iso(Date.now() + 2 * DAY_MS) });
    expect(bannerTitle('The free trial ends in 2 days')).toBeTruthy();
    expect((await cells())[0]).toBe(`StatusEnding${TRIAL_LINE}`);
    expect((await cells())[2]).toMatch(/^Free trial ends/);
    expect(grace()).toBeNull();
    expect(cta()).toBeNull();
  });

  it('set not to renew: when it ends', async () => {
    await billing({ cancelAtPeriodEnd: true });
    expect(bannerTitle('Set not to renew')).toBeTruthy();
    expect(await cells()).toContain('Ends onAugust 1, 2027');
    expect(grace()).toBeNull();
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
      expect(screen.getByText(MESH_STAYS_FREE)).toBeTruthy();
      view.unmount();
    }
  });
});

// UI review 2026-12-09, round 3: the placeholder's cards were shorter than the page's, so the
// page jumped twice on a cold load. Round 4: a trial and a notice moved them too. The browser
// measures the tops (shoot.ts, first-paint); here the placeholder is held to the page's own
// frames, box for box, in every state of a subscribed club.
describe("Billing's placeholder", () => {
  const cards = (root: ParentNode) => steadyFrames(root, '[data-slot="plan-price"] *');

  it.each([
    ['paid', { status: 'active' as const }],
    [
      'on the free trial',
      { status: 'trialing' as const, paidThrough: iso(Date.now() + 10 * DAY_MS) },
    ],
    [
      'ending its trial',
      { status: 'trialing' as const, paidThrough: iso(Date.now() + 2 * DAY_MS) },
    ],
    ['set not to renew', { cancelAtPeriodEnd: true }],
    ['past due', { status: 'past_due' as const, paidThrough: iso(Date.now() - 2 * DAY_MS) }],
  ])(
    "draws a %s club's cards, row for row: Status and its line, Plan and price, the date, Manage subscription, and the invoices' empty state",
    async (_, change) => {
      await billing(change);
      const page = cards(document);
      continueLoadingRun();
      const { container } = render(<Loading layout="billing" />);
      const shape = cards(container);
      expect(Object.keys(shape)).toEqual(['plan', 'invoices']);
      expect(shape).toEqual(page);
      // Its words and values are placeholders, hidden from screen readers.
      for (const card of container.querySelectorAll(`[${STEADY_ATTRIBUTE}]`)) {
        expect(card.getAttribute('aria-hidden')).toBe('true');
        expect(within(card as HTMLElement).queryAllByRole('heading')).toHaveLength(0);
      }
    },
  );

  it('puts what needs attention after the cards, never above them', async () => {
    await billing({ status: 'past_due', paidThrough: iso(Date.now() - 2 * DAY_MS) });
    const notice = document.querySelector<HTMLElement>('[data-slot="billing-notice"]')!;
    for (const c of BILLING_PLACE.notice.split(' ')) expect(notice.classList).toContain(c);
    const grid = notice.parentElement!;
    for (const c of BILLING_GRID.split(' ')) expect(grid.classList).toContain(c);
    // The plan, the notice, the invoices: each in its place (under the plan beside the sidebar,
    // under the invoices on a phone).
    const [plan, , invoices] = grid.children;
    expect(plan!.className).toContain(BILLING_PLACE.plan);
    expect(plan!.querySelector(`[${STEADY_ATTRIBUTE}="plan"]`)).toBeTruthy();
    expect(invoices!.className).toBe(BILLING_PLACE.invoices);
    expect(invoices!.querySelector(`[${STEADY_ATTRIBUTE}="invoices"]`)).toBeTruthy();
    expect([...grid.children].indexOf(notice)).toBe(1);
  });
});
