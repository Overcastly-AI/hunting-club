// Subscription lifecycle fields and billing events (product order item 4) against DynamoDB Local:
// applyStripeEvent stores Stripe's trial and cancel times and the first payment, and writes each
// billing event exactly once, in the same transaction, however many Stripe events report it and
// however often one is replayed.
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import type { ServiceEventName } from '@huntclub/shared/productEvents';
import type { StripeEventApply, StripePayment } from '@huntclub/shared';
import { SERVICE } from '../actor';
import { serviceEventRows } from '../productEvents';
import { createCtx } from '../db';
import { World } from '../testing/world';

let w: World;
let club: string;

const TRIAL_START = '2026-11-01T08:00:00.000Z';
const TRIAL_END = '2026-11-15T08:00:00.000Z';
const FIRST_PAID = '2026-11-15T09:00:00.000Z';
const RENEWED = '2026-12-15T09:00:00.000Z';
const FAILED = '2027-01-15T09:00:00.000Z';
const CANCELED = '2027-01-20T09:00:00.000Z';
const DAYS = [TRIAL_START, FIRST_PAID, RENEWED, FAILED, CANCELED].map((t) => t.slice(0, 10));

beforeEach(async () => {
  w = await World.create();
  club = await w.provisionClub('Fresh', 'ada');
});
afterEach(() => w.destroy());

/** The club's billing events of one kind (every day the scenario touches). */
async function events(event: ServiceEventName) {
  const all = (await Promise.all(DAYS.map((day) => w.eventsOn(day)))).flat();
  return all.filter((item) => item.clubId === club && item.event === event);
}
const subscription = () => w.data.getSubscription(SERVICE, club);

/** A Stripe event about the club's subscription: trialing in test mode unless told otherwise. */
const sync = (overrides: Partial<StripeEventApply> = {}) =>
  w.stripeSync(club, {
    status: 'trialing',
    interval: 'year',
    livemode: false,
    trialStartedAt: TRIAL_START,
    trialEndsAt: TRIAL_END,
    ...overrides,
  });
const paid = (invoiceId: string, at: string, renewal = true): StripePayment => ({
  invoiceId,
  outcome: 'paid',
  at,
  renewal,
  attempt: 1,
});
const apply = (input: StripeEventApply) => w.data.applyStripeEvent(SERVICE, input);

describe('each billing event, exactly once', () => {
  it('trial_started: once, from whichever Stripe event reports the trial first', async () => {
    // checkout.session.completed, customer.subscription.created and a $0 invoice.paid.
    for (let i = 0; i < 3; i++) await apply(sync());
    expect(await events('trial_started')).toEqual([
      expect.objectContaining({
        ts: TRIAL_START,
        interval: 'year',
        internal: true,
        livemode: false,
        SK: `trial_started#sub_${club}#service`,
      }),
    ]);
    expect(await subscription()).toMatchObject({
      trialStartedAt: TRIAL_START,
      trialEndsAt: TRIAL_END,
    });
    expect((await subscription())?.firstPaidAt).toBeUndefined();
  });

  it('subscription_activated on the first payment only, then subscription_renewed', async () => {
    await apply(sync());
    // The trial's end bills the first period (a "cycle" invoice, but the first money taken).
    await apply(sync({ status: 'active', payment: paid('in_1', FIRST_PAID) }));
    await apply(sync({ status: 'active' }));
    expect(await events('subscription_activated')).toEqual([
      expect.objectContaining({ ts: FIRST_PAID, interval: 'year' }),
    ]);
    expect(await events('subscription_renewed')).toEqual([]);
    await apply(sync({ status: 'active', payment: paid('in_2', RENEWED) }));
    expect(await events('subscription_renewed')).toEqual([
      expect.objectContaining({ ts: RENEWED, SK: `subscription_renewed#in_2#service` }),
    ]);
    expect(await events('subscription_activated')).toHaveLength(1);
    // The first payment's time is never moved by a later one.
    expect((await subscription())?.firstPaidAt).toBe(FIRST_PAID);
  });
});

describe('payments, exactly once', () => {
  it('subscription_activated for a plan paid at once (no trial), and no renewal for a non-cycle invoice', async () => {
    const noTrial = {
      trialStartedAt: undefined,
      trialEndsAt: undefined,
      status: 'active' as const,
    };
    await apply(sync({ ...noTrial, payment: paid('in_1', FIRST_PAID, false) }));
    await apply(sync({ ...noTrial, payment: paid('in_p', RENEWED, false) }));
    expect(await events('trial_started')).toEqual([]);
    expect(await events('subscription_activated')).toHaveLength(1);
    expect(await events('subscription_renewed')).toEqual([]);
  });
});

describe('failed payments and cancels, exactly once', () => {
  it('payment_failed: once per failed try', async () => {
    await apply(sync());
    const failed = { invoiceId: 'in_3', outcome: 'failed', at: FAILED, renewal: true } as const;
    await apply(sync({ status: 'past_due', payment: { ...failed, attempt: 1 } }));
    await apply(sync({ status: 'past_due', payment: { ...failed, attempt: 2 } }));
    expect(await events('payment_failed')).toEqual([
      expect.objectContaining({ attempt: 1, SK: 'payment_failed#in_3#1#service' }),
      expect.objectContaining({ attempt: 2, SK: 'payment_failed#in_3#2#service' }),
    ]);
  });

  it("subscription_canceled: once, with Stripe's reason and time, stored on the subscription", async () => {
    await apply(sync());
    const canceled = sync({
      status: 'canceled',
      canceledAt: CANCELED,
      cancelReason: 'payment_failed',
    });
    // customer.subscription.updated, then customer.subscription.deleted.
    await apply(canceled);
    await apply({ ...canceled, eventId: 'evt_deleted' });
    expect(await events('subscription_canceled')).toEqual([
      expect.objectContaining({ ts: CANCELED, reason: 'payment_failed', interval: 'year' }),
    ]);
    expect(await subscription()).toMatchObject({
      status: 'canceled',
      canceledAt: CANCELED,
      cancelReason: 'payment_failed',
    });
  });
});

describe('replaying a Stripe event', () => {
  it('the same event twice: one event and one set of fields', async () => {
    const first = sync({ status: 'active', payment: paid('in_1', FIRST_PAID) });
    expect(await apply(first)).toBe('applied');
    const fields = await subscription();
    w.clock.advance(86_400_000);
    expect(await apply(first)).toBe('duplicate');
    expect(await subscription()).toEqual(fields);
    expect(await events('trial_started')).toHaveLength(1);
    expect(await events('subscription_activated')).toHaveLength(1);
  });

  it('an event another Stripe event already wrote is skipped, and the fields still saved', async () => {
    // As if a concurrent Stripe event about the same trial had written it first.
    const ctx = createCtx({
      client: w.raw,
      tableName: w.tableName,
      events: {
        userKey: () => Promise.resolve(new Uint8Array(32)),
        internalAccounts: () => Promise.resolve(new Set<string>()),
        onError: (error) => {
          throw error;
        },
      },
    });
    const [row] = await serviceEventRows(ctx, [
      {
        event: 'trial_started',
        clubId: club,
        at: TRIAL_START,
        scope: `sub_${club}`,
        extras: { interval: 'year' },
      },
    ]);
    await w.raw.send(new PutCommand({ TableName: w.tableName, Item: row }));
    expect(await apply(sync())).toBe('applied');
    expect(await events('trial_started')).toHaveLength(1);
    expect((await subscription())?.trialStartedAt).toBe(TRIAL_START);
  });
});

describe('existing behavior unchanged', () => {
  it('a sync without lifecycle fields stores none and records no billing event', async () => {
    await w.startPlan(club);
    expect(await subscription()).toMatchObject({ status: 'active' });
    const sub = await subscription();
    for (const field of ['trialStartedAt', 'trialEndsAt', 'firstPaidAt', 'canceledAt']) {
      expect(sub).not.toHaveProperty(field);
    }
    for (const event of [
      'trial_started',
      'subscription_activated',
      'subscription_canceled',
    ] as const) {
      expect(await events(event)).toEqual([]);
    }
  });
});
