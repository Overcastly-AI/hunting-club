import {
  BILLING_AGREEMENT,
  CLUB_PRICING,
  DAY_MS,
  LEGAL_DOCS,
  LEGAL_PATHS,
  REFUND_POLICY,
  renewalDisclosure,
  sentenceText,
  TRIAL_ONCE,
  ENTITLEMENT_GRACE_DAYS,
  SUBSCRIPTION_STATUS_LABELS,
  type Subscription,
} from '@huntclub/shared';
import { CHECKOUT_CONFIRMING, CHECKOUT_OPEN_MINUTES } from '@huntclub/shared/checkoutOpen';
import { render, screen, within } from '@testing-library/react';
import { COMP_PLAN } from '../pages/billingCopy';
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
import { CLUB_SHAPE_CLUB, clubShapeKey } from '../clubShape';
import { EASE_IN } from '../pages/billingNotices';
import { BILLING_GRID } from '../shell/layout';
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

const cta = () => screen.queryByRole<HTMLButtonElement>('button', { name: CLUB_PRICING.cta });
const manage = () => screen.queryByRole('button', { name: 'Manage subscription' });

/** Checkout without the trial: its own button and terms, and no line promises a free trial. */
function expectNoTrialOffer() {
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
const statusLine = () => document.querySelector('[data-slot="fact-hint"]');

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
// page jumped twice on a cold load. Round 4: a trial, a notice or the offer to subscribe moved
// them too, and a paid club must not carry their space: the page remembers the club's shape on
// this device and the placeholder draws it. The browser measures the tops (shoot.ts,
// first-paint); here the placeholder is held to the page's own parts and frames, box for box.
describe("Billing's placeholder", () => {
  const cards = (root: ParentNode) => steadyFrames(root, '[data-slot="plan-price"] *');

  /** The layout's parts in order: each notice by its icon, the plan card, the Subscribe card. */
  const outline = (root: ParentNode) =>
    [
      ...root
        .querySelector('[data-slot="billing"]')!
        .querySelectorAll(
          `[data-slot="alert"], [${STEADY_ATTRIBUTE}], [data-slot="subscribe-card"], [data-slot="fact-hint"]`,
        ),
    ].map((el) =>
      el.matches('[data-slot="alert"]')
        ? `notice ${el.querySelector('svg')!.getAttribute('class')}`
        : el.matches('[data-slot="fact-hint"]')
          ? 'status line'
          : (el.getAttribute(STEADY_ATTRIBUTE) ?? 'subscribe'),
    );

  /** The placeholder as React draws it now, from what the page remembered. */
  function placeholder() {
    continueLoadingRun();
    return render(<Loading layout="billing" />);
  }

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
    [
      'past its grace period',
      { status: 'past_due' as const, paidThrough: iso(Date.now() - 30 * DAY_MS) },
    ],
    ['unpaid', { status: 'unpaid' as const, paidThrough: iso(Date.now() - 30 * DAY_MS) }],
    ['canceled', { status: 'canceled' as const, paidThrough: iso(Date.now() - 20 * DAY_MS) }],
    ['with no subscription', null],
  ])(
    "draws a %s club's shape as it last saw it: its notice, cards and rows where the page puts them",
    async (_, change) => {
      for (const trialAvailable of [true, false]) {
        const view = await billing(change, { ...sampleData(), trialAvailable });
        const page = { outline: outline(document), cards: cards(document) };
        const shape = placeholder();
        const { container } = shape;
        expect(outline(container)).toEqual(page.outline);
        expect(cards(container)).toEqual(page.cards);
        // Its words and values are placeholders, hidden from screen readers.
        expect(container.querySelector('[data-shape="billing"]')).toBeTruthy();
        expect(within(container).queryAllByRole('heading')).toHaveLength(0);
        for (const card of container.querySelectorAll(`[${STEADY_ATTRIBUTE}], [data-slot="alert"]`))
          expect(card.getAttribute('aria-hidden')).toBe('true');
        shape.unmount();
        view.unmount();
        localStorage.clear();
      }
    },
  );

  // UI Director, round 4: only on a first load with nothing kept may the notice come in late,
  // and then its words fade in (200 ms, none under reduced motion) rather than snapping.
  // #349 review: its box is drawn whole, in its place, in the same render the loaded cards move
  // to theirs; only the opacity of what is inside it moves.
  it.each([
    ['ending its trial', { status: 'trialing', paidThrough: iso(Date.now() + 2 * DAY_MS) }],
    ['past due', { status: 'past_due', paidThrough: iso(Date.now() - 2 * DAY_MS) }],
  ] as const)(
    "draws a %s club's notice in the render its cards load, on a first visit",
    async (_, change) => {
      const page = '[data-slot="billing"]:not([data-shape])';
      // Each DOM commit as it lands: is the loaded plan card there, and the notice above it?
      const commits: { cards: boolean; notice: Element | null }[] = [];
      const watch = new MutationObserver(() => {
        const layout = document.querySelector(page);
        commits.push({
          cards: !!layout?.querySelector(`[${STEADY_ATTRIBUTE}="plan"]`),
          notice: layout?.firstElementChild?.matches('[data-slot="alert"]')
            ? layout.firstElementChild
            : null,
        });
      });
      watch.observe(document.body, { childList: true, subtree: true });
      await billing(change);
      watch.disconnect();
      const loaded = commits.find((c) => c.cards);
      expect(loaded?.notice).toBeTruthy();
      const notice = loaded!.notice!;
      // The box itself never fades or hides (its own classes, not its children's `*:` ones): it
      // holds its space from that render.
      const own = [...notice.classList].filter((c) => !c.includes('*:'));
      expect(own.join(' ')).not.toMatch(/animate-in|fade-in|opacity-|hidden|invisible/);
      expect(notice.getAttribute('aria-hidden')).toBeNull();
      // What is inside it fades in, from that render, unless motion is reduced.
      for (const c of EASE_IN.split(' ')) expect(notice.classList).toContain(c);
      expect(EASE_IN).toMatch(/(^| )motion-safe:\*:animate-in( |$)/);
    },
  );

  it('draws the notice at once where its place was held', async () => {
    const pastDue = { status: 'past_due', paidThrough: iso(Date.now() - 2 * DAY_MS) } as const;
    const notice = () => document.querySelector<HTMLElement>('[data-slot="alert"]')!;
    (await billing(pastDue)).unmount();
    // Kept from that load: its placeholder held the notice's place.
    await billing(pastDue);
    expect(notice().className).not.toMatch(/animate-in/);
  });

  it("keeps only the shape, under the club's id", async () => {
    await billing({ status: 'past_due', paidThrough: iso(Date.now() - 2 * DAY_MS) });
    const clubId = sampleData().club!.id;
    expect(localStorage.getItem(CLUB_SHAPE_CLUB)).toBe(clubId);
    expect(JSON.parse(localStorage.getItem(clubShapeKey('billing', clubId))!)).toEqual({
      plan: 'pastDue',
      notice: 'pastDue',
      offer: null,
    });
  });

  // UI Director, #346 review (2026-12-10): a first visit's content area was blank until the
  // club loaded; it draws the paid plan's shape, the one a kept paid shape draws.
  it('draws a paid club’s shape, no notice, for a club it has not seen', async () => {
    const view = await billing({ status: 'active' });
    const paid = { outline: outline(document), cards: cards(document) };
    view.unmount();
    localStorage.clear();
    const { container } = placeholder();
    expect(container.querySelector('[data-shape="billing"]')).toBeTruthy();
    expect(container.querySelector('[data-slot="alert"]')).toBeNull();
    expect(outline(container)).toEqual(paid.outline);
    expect(cards(container)).toEqual(paid.cards);
  });

  it('puts what needs attention above the cards, where it is seen', async () => {
    await billing({ status: 'past_due', paidThrough: iso(Date.now() - 2 * DAY_MS) });
    const layout = document.querySelector('[data-slot="billing"]')!;
    const [notice, grid] = layout.children;
    expect(notice!.getAttribute('data-slot')).toBe('alert');
    for (const c of BILLING_GRID.split(' ')) expect(grid!.classList).toContain(c);
    expect(grid!.querySelector(`[${STEADY_ATTRIBUTE}="plan"]`)).toBeTruthy();
    expect(grid!.querySelector(`[${STEADY_ATTRIBUTE}="invoices"]`)).toBeTruthy();
  });
});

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
    expect(screen.getByText(MESH_STAYS_FREE)).toBeTruthy();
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
