// Port of supabase/tests/database/30_billing_and_service_tables.test.sql: plans,
// subscriptions, Stripe events and map packs (service-written data).
import {
  CLUB_PRICING,
  type MapPackStart,
  type StripeEventApply,
  mapPackKey,
} from '@huntclub/shared';
import { ANONYMOUS, SERVICE } from '../index';
import { World, expectCode } from '../testing/world';

let w: World;
const oak = () => w.club('Oak Ridge');

const PACK = (): MapPackStart => ({
  propertyId: w.property('Home Farm'),
  bounds: [-90, 40, -89.9, 40.1],
  minZoom: 10,
  maxZoom: 16,
  source: 'usgs',
});
let packId: string;
const syncOak = (eventId: string, overrides: Partial<StripeEventApply> = {}) =>
  w.stripeSync(oak(), { eventId, ...overrides });

beforeAll(async () => {
  w = await World.seedTwoClubs();
  packId = (await w.data.startMapPackBuild(w.as('ada'), oak(), PACK())).id;
  await w.data.finishMapPack(SERVICE, oak(), packId, {
    sizeBytes: 1024,
    builtAt: w.clock.inDays(0),
  });
  await w.data.putPlan(SERVICE, { id: 'retired_plan', name: 'Old', memberLimit: 5, active: false });
});
afterAll(() => w.destroy());

describe('plans', () => {
  it('seeds the club plan with its monthly and yearly prices and the placeholder member limit', async () => {
    const [plan] = await w.data.listPlans(ANONYMOUS);
    expect(plan).toMatchObject({
      id: 'club_standard',
      memberLimit: 50,
      prices: {
        month: CLUB_PRICING.intervals.month.amountCents,
        year: CLUB_PRICING.intervals.year.amountCents,
      },
    });
  });

  it('updates a stored plan that predates pricing, and leaves an up-to-date one alone', async () => {
    await w.data.putPlan(SERVICE, {
      id: 'club_standard',
      name: 'Club',
      memberLimit: 50,
      active: true,
    });
    await w.data.seedPlans(SERVICE);
    const [updated] = await w.data.listPlans(ANONYMOUS);
    expect(updated?.prices).toBeDefined();
    await w.data.seedPlans(SERVICE);
    expect((await w.data.listPlans(ANONYMOUS))[0]?.updatedAt).toBe(updated?.updatedAt);
  });

  it('anyone can read active plans', async () => {
    expect((await w.data.listPlans(ANONYMOUS)).map((p) => p.id)).toEqual(['club_standard']);
    expect((await w.data.listPlans(SERVICE)).map((p) => p.id).sort()).toEqual([
      'club_standard',
      'retired_plan',
    ]);
  });

  it('anonymous users cannot change plans', async () => {
    await expectCode(
      w.data.putPlan(ANONYMOUS, {
        id: 'club_standard',
        name: 'Free',
        memberLimit: 1000,
        active: true,
      }),
      'not_authenticated',
    );
  });

  it('admins cannot change plans', async () => {
    await expectCode(
      w.data.putPlan(w.as('ada'), {
        id: 'club_standard',
        name: 'Big',
        memberLimit: 1000,
        active: true,
      }),
      'forbidden',
    );
    const [plan] = await w.data.listPlans(ANONYMOUS);
    expect(plan?.memberLimit).toBe(50);
  });
});

describe('subscriptions', () => {
  it("an admin reads their own club's subscription only", async () => {
    expect((await w.data.getSubscription(w.as('ada'), oak()))?.status).toBe('active');
    await expectCode(w.data.getSubscription(w.as('ada'), w.club('Pine Hollow')), 'no_club_access');
  });

  it('an admin cannot edit the subscription', async () => {
    await expectCode(
      w.data.applyStripeEvent(
        w.as('ada'),
        syncOak('evt_admin1', { paidThrough: '9999-12-31T00:00:00.000Z' }),
      ),
      'forbidden',
    );
  });

  it('an admin cannot create subscriptions', async () => {
    await expectCode(
      w.data.applyStripeEvent(
        w.as('ada'),
        syncOak('evt_admin2', { stripeSubscriptionId: 'sub_x' }),
      ),
      'forbidden',
    );
  });

  it('a member cannot read billing', async () => {
    await expectCode(w.data.getSubscription(w.as('max'), oak()), 'forbidden');
  });

  it('the webhook Lambda (service) updates subscriptions', async () => {
    expect(
      await w.data.applyStripeEvent(SERVICE, syncOak('evt_pastdue', { status: 'past_due' })),
    ).toBe('applied');
    expect((await w.data.getSubscription(SERVICE, oak()))?.status).toBe('past_due');
  });
});

describe('Stripe events', () => {
  it('the service records processed Stripe events', async () => {
    expect(await w.data.applyStripeEvent(SERVICE, syncOak('evt_123'))).toBe('applied');
    expect(await w.data.getStripeEvent(SERVICE, 'evt_123')).toMatchObject({ eventId: 'evt_123' });
  });

  it('a Stripe event is processed at most once', async () => {
    expect(await w.data.applyStripeEvent(SERVICE, syncOak('evt_123', { status: 'canceled' }))).toBe(
      'duplicate',
    );
    expect((await w.data.getSubscription(SERVICE, oak()))?.status).toBe('active');
  });

  it('signed-in users cannot read Stripe events', async () => {
    await expectCode(w.data.getStripeEvent(w.as('ada'), 'evt_123'), 'forbidden');
  });

  it('signed-in users cannot write Stripe events', async () => {
    await expectCode(w.data.applyStripeEvent(w.as('ada'), syncOak('evt_fake')), 'forbidden');
    expect(await w.data.getStripeEvent(SERVICE, 'evt_fake')).toBeUndefined();
  });

  // New with DynamoDB: the event record and the subscription commit together, and a
  // failed apply records nothing, so Stripe's retry gets another chance.
  it('a Stripe subscription belongs to exactly one club; a failed apply records nothing', async () => {
    await expectCode(
      w.data.applyStripeEvent(SERVICE, syncOak('evt_steal', { clubId: w.club('Pine Hollow') })),
      'conflict',
    );
    expect(await w.data.getStripeEvent(SERVICE, 'evt_steal')).toBeUndefined();
  });
});

describe('a club with two Stripe subscriptions', () => {
  // Checkout completed twice, or a new subscription after the old one: the club's
  // billing follows one subscription, and a stale one never downgrades it.
  let twin: string;
  const old = () => `sub_${twin}`;
  const NEW = 'sub_twin_new';
  const apply = (overrides: Partial<StripeEventApply>) =>
    w.data.applyStripeEvent(SERVICE, w.stripeSync(twin, overrides));
  const billing = async () => w.data.getSubscription(SERVICE, twin);

  beforeAll(async () => {
    twin = await w.createClub('Twin Pines', 'tess');
  });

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

describe('map packs', () => {
  it("a member reads their club's map packs", async () => {
    expect((await w.data.listMapPacks(w.as('max'), oak())).map((p) => p.s3Key)).toEqual([
      mapPackKey(oak(), packId),
    ]);
  });

  it('members cannot start or finish map packs', async () => {
    await expectCode(w.data.startMapPackBuild(w.as('max'), oak(), PACK()), 'forbidden');
    await expectCode(
      w.data.finishMapPack(w.as('ada'), oak(), packId, {
        sizeBytes: 1,
        builtAt: w.clock.inDays(0),
      }),
      'forbidden',
    );
  });

  it('admins cannot delete map packs (map-pack Lambda only)', async () => {
    const [pack] = await w.data.listMapPacks(SERVICE, oak());
    await expectCode(w.data.deleteMapPack(w.as('ada'), oak(), pack!.id), 'forbidden');
    expect(await w.data.listMapPacks(SERVICE, oak())).toHaveLength(1);
  });

  it("another club cannot see this club's packs", async () => {
    await expectCode(w.data.listMapPacks(w.as('pat'), oak()), 'no_club_access');
  });

  it('anonymous users cannot read map packs', async () => {
    await expectCode(w.data.listMapPacks(ANONYMOUS, oak()), 'not_authenticated');
  });
});
