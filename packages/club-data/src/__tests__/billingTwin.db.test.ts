// A club with two Stripe subscriptions. Checkout completed twice,
// or a new subscription after the old one: the club's billing follows one subscription, and a
// stale one never downgrades it.
import type { StripeEventApply } from '@huntclub/shared';
import { SERVICE } from '../index';
import { expectCode, seededWorld } from '../testing/world';

const w = seededWorld();
const oak = () => w.club('Oak Ridge');

let twin: string;
const old = () => `sub_${twin}`;
const NEW = 'sub_twin_new';
const apply = (overrides: Partial<StripeEventApply>) =>
  w.data.applyStripeEvent(SERVICE, w.stripeSync(twin, overrides));
const billing = async () => w.data.getSubscription(SERVICE, twin);

beforeAll(async () => {
  twin = await w.createClub('Twin Pines', 'tess');
});

describe('a club with two Stripe subscriptions', () => {
  it('records the subscription the club follows', async () => {
    expect(await billing()).toMatchObject({ stripeSubscriptionId: old(), status: 'active' });
  });

  it('a second subscription that is not paid never replaces the active one', async () => {
    expect(await apply({ stripeSubscriptionId: NEW, status: 'incomplete' })).toBe(
      'other_subscription',
    );
    expect(await billing()).toMatchObject({
      stripeSubscriptionId: old(),
      stripeCustomerId: `cus_${twin}`,
      status: 'active',
    });
  });

  it('while both are live the club keeps following the one it has', async () => {
    const paidThrough = w.clock.inDays(400);
    expect(await apply({ stripeSubscriptionId: NEW, paidThrough })).toBe('other_subscription');
    expect(await billing()).toMatchObject({ stripeSubscriptionId: old(), status: 'active' });
  });

  it('when the followed one is canceled the club moves to the live one instead of lapsing', async () => {
    expect(await apply({ status: 'canceled' })).toBe('other_subscription');
    expect(await billing()).toMatchObject({
      stripeSubscriptionId: NEW,
      stripeCustomerId: 'cus_twin_new',
      status: 'active',
      paidThrough: w.clock.inDays(400),
    });
    expect((await w.data.getEntitlement(w.as('tess'), twin)).status).toBe('active');
  });

  it('a late event from the canceled subscription never downgrades the club', async () => {
    expect(await apply({ status: 'canceled', paidThrough: w.clock.inDays(1) })).toBe(
      'other_subscription',
    );
    expect(await billing()).toMatchObject({ stripeSubscriptionId: NEW, status: 'active' });
  });

  it('an out-of-order event cannot revive a canceled subscription', async () => {
    expect(await apply({ status: 'active', paidThrough: w.clock.inDays(900) })).toBe(
      'other_subscription',
    );
    expect(await billing()).toMatchObject({ stripeSubscriptionId: NEW, status: 'active' });
  });
});

describe('a club with two Stripe subscriptions', () => {
  it("the followed subscription's own events apply, including its downgrade", async () => {
    expect(await apply({ stripeSubscriptionId: NEW, status: 'past_due' })).toBe('applied');
    expect(await billing()).toMatchObject({ stripeSubscriptionId: NEW, status: 'past_due' });
    expect(await apply({ stripeSubscriptionId: NEW, status: 'canceled' })).toBe('applied');
    expect(await billing()).toMatchObject({ stripeSubscriptionId: NEW, status: 'canceled' });
  });

  it('after both ended, a new subscription becomes the one the club follows', async () => {
    expect(await apply({ stripeSubscriptionId: 'sub_twin_third', status: 'trialing' })).toBe(
      'applied',
    );
    expect(await billing()).toMatchObject({
      stripeSubscriptionId: 'sub_twin_third',
      status: 'trialing',
    });
  });

  it('a repeated event id changes nothing', async () => {
    const event = w.stripeSync(twin, { stripeSubscriptionId: 'sub_twin_third', status: 'unpaid' });
    expect(await w.data.applyStripeEvent(SERVICE, event)).toBe('applied');
    expect(await w.data.applyStripeEvent(SERVICE, { ...event, status: 'active' })).toBe(
      'duplicate',
    );
    expect((await billing())?.status).toBe('unpaid');
  });

  it('two events for the club racing each other both land', async () => {
    const events = [
      w.stripeSync(twin, { stripeSubscriptionId: 'sub_twin_third', status: 'active' }),
      w.stripeSync(twin, { stripeSubscriptionId: 'sub_twin_fourth', status: 'incomplete' }),
    ];
    await Promise.all(events.map((e) => w.data.applyStripeEvent(SERVICE, e)));
    for (const { eventId } of events) {
      expect(await w.data.getStripeEvent(SERVICE, eventId)).toBeDefined();
    }
    // Whichever committed first, the club ends on the paid one.
    expect(await billing()).toMatchObject({
      stripeSubscriptionId: 'sub_twin_third',
      status: 'active',
    });
  });
});

describe('a club with two Stripe subscriptions', () => {
  it("each of the club's subscriptions still belongs to it alone", async () => {
    await expectCode(
      w.data.applyStripeEvent(
        SERVICE,
        w.stripeSync(oak(), { stripeSubscriptionId: NEW, stripeCustomerId: 'cus_x' }),
      ),
      'conflict',
    );
  });

  it("deleting the club frees every one of its subscriptions' records", async () => {
    await w.data.deleteClub(SERVICE, twin);
    const pine = w.club('Pine Hollow');
    for (const id of [old(), NEW, 'sub_twin_third', 'sub_twin_fourth']) {
      // Only possible once the club's record of the subscription is gone.
      expect(
        await w.data.applyStripeEvent(
          SERVICE,
          w.stripeSync(pine, { stripeSubscriptionId: id, status: 'canceled' }),
        ),
      ).toBe('other_subscription');
    }
  });
});
