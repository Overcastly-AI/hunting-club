// Billing's placeholder (the Loading layout "billing"): it draws the club's shape as the page last
// saw it on this device, notice, cards and rows box for box, so the page never jumps.
import { DAY_MS } from '@huntclub/shared';
import { render, within } from '@testing-library/react';
import { CLUB_SHAPE_CLUB, clubShapeKey } from '../clubShape';
import { continueLoadingRun, Loading } from '../components/Loading';
import { STEADY_ATTRIBUTE } from '../components/shapes';
import { EASE_IN } from '../pages/billingNotices';
import { BILLING_GRID } from '../shell/layout';
import { billing } from '../testing/billing';
import { iso } from '../testing/clock';
import { sampleData } from '../testing/fakeClubApi';
import { steadyFrames } from '../testing/steady';

// UI review 2026-12-09, round 3: the placeholder's cards were shorter than the page's, so the
// page jumped twice on a cold load. Round 4: a trial, a notice or the offer to subscribe moved
// them too, and a paid club must not carry their space: the page remembers the club's shape on
// this device and the placeholder draws it. The browser measures the tops (shoot.ts,
// first-paint); here the placeholder is held to the page's own parts and frames, box for box.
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
  ['ending its trial', { status: 'trialing' as const, paidThrough: iso(Date.now() + 2 * DAY_MS) }],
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

describe("Billing's placeholder: the kept shape", () => {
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
