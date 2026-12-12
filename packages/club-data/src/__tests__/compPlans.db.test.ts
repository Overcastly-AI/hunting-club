// Complimentary club plans (product order item 9) against DynamoDB Local: only an operator grants
// one; it is the club's plan (club_standard, source comp) and its signed entitlement until its
// last day; the hourly sweep then lapses it as a canceled plan lapses; comp_granted and comp_ended
// are each recorded once however often the grant or the sweep runs; and Stripe never ends a pilot
// club's plan unless the club subscribes.
import {
  CLUB_STANDARD_PLAN_ID,
  compPaidThrough,
  DAY_MS,
  ENTITLEMENT_GRACE_DAYS,
  hasClubFeatures,
} from '@huntclub/shared';
import type { ServiceEventName } from '@huntclub/shared/productEvents';
import { ANONYMOUS, SERVICE } from '../index';
import { POLYGON, World, expectCode } from '../testing/world';

let w: World;
let club: string;

beforeEach(async () => {
  w = await World.create();
  club = await w.provisionClub('Pilot Lodge', 'pam');
});
afterEach(() => w.destroy());

/** The UTC day `days` from the test clock's now. */
const dayIn = (days: number) => w.clock.inDays(days).slice(0, 10);
const owner = () => w.makeOperator('owner');
const grant = (until: string, clubId = club) => w.data.grantCompPlan(owner(), { clubId, until });
const subscription = () => w.data.getSubscription(SERVICE, club);

/** The club's events of one kind on the given UTC days. */
async function events(event: ServiceEventName, days: readonly string[]) {
  const all = (await Promise.all(days.map((day) => w.eventsOn(day)))).flat();
  return all.filter((item) => item.clubId === club && item.event === event);
}

describe('who may grant one', () => {
  it('an operator grants it: the club plan, from no Stripe, with no card', async () => {
    const until = dayIn(60);
    expect(await grant(until)).toEqual({
      clubId: club,
      clubName: 'Pilot Lodge',
      paidThrough: compPaidThrough(until),
    });
    const sub = await subscription();
    expect(sub).toMatchObject({
      clubId: club,
      planId: CLUB_STANDARD_PLAN_ID,
      status: 'active',
      source: 'comp',
      paidThrough: compPaidThrough(until),
    });
    for (const field of ['stripeCustomerId', 'stripeSubscriptionId', 'interval', 'firstPaidAt']) {
      expect(sub).not.toHaveProperty(field);
    }
  });

  it('refuses a club admin, even for their own club, and changes nothing', async () => {
    await expectCode(
      w.data.grantCompPlan(w.as('pam'), { clubId: club, until: dayIn(60) }),
      'forbidden',
    );
    await expectCode(w.data.listCompPlans(w.as('pam')), 'forbidden');
    await expectCode(
      w.data.grantCompPlan(ANONYMOUS, { clubId: club, until: dayIn(60) }),
      'not_authenticated',
    );
    expect(await subscription()).toBeNull();
  });
});

describe('what a grant refuses, and what it follows', () => {
  it('refuses a club that pays through Stripe, a past day, a day too far and an unknown club', async () => {
    await expectCode(grant(dayIn(-1)), 'invalid');
    await expectCode(grant(dayIn(800)), 'invalid');
    await expectCode(grant(dayIn(30), '00000000-0000-4000-8000-0000000000ff'), 'not_found');
    await w.startPlan(club);
    await expectCode(grant(dayIn(30)), 'conflict');
    const sub = await subscription();
    expect(sub).toMatchObject({ status: 'active', stripeSubscriptionId: `sub_${club}` });
    expect(sub?.source).toBeUndefined();
  });

  it('may follow a lapsed Stripe plan, keeping its customer for a later Checkout', async () => {
    await w.startPlan(club, { status: 'canceled' });
    await grant(dayIn(30));
    expect(await subscription()).toMatchObject({
      source: 'comp',
      status: 'active',
      stripeCustomerId: `cus_${club}`,
    });
  });
});

describe('the plan and its lapse', () => {
  it('opens club features and signs the entitlement through its last day, then lapses as normal', async () => {
    const until = dayIn(10);
    await grant(until);
    const paidThrough = compPaidThrough(until);
    const open = await w.data.getEntitlement(w.as('pam'), club);
    // The same entitlement a paid plan gets: paid through its last day, plus the grace days.
    expect(open).toEqual({
      clubId: club,
      status: 'active',
      paidThrough,
      featuresUntil: new Date(
        Date.parse(paidThrough) + ENTITLEMENT_GRACE_DAYS * DAY_MS,
      ).toISOString(),
    });
    // Club features work: an admin edits the club's places.
    await w.data.createProperty(w.as('pam'), club, { name: 'Home Farm', boundary: POLYGON });

    // Its last day: nothing ends yet.
    w.clock.advance(9 * DAY_MS);
    expect(await w.data.endCompPlans(SERVICE)).toBe(0);
    expect((await subscription())?.status).toBe('active');

    // The day after: the sweep lapses it, as Stripe lapses a canceled plan.
    w.clock.advance(2 * DAY_MS);
    expect(await w.data.endCompPlans(SERVICE)).toBe(1);
    expect(await subscription()).toMatchObject({
      status: 'canceled',
      source: 'comp',
      canceledAt: paidThrough,
    });
    const closed = await w.data.getEntitlement(w.as('pam'), club);
    expect(closed).toMatchObject({ clubId: club, status: 'canceled', paidThrough });
    expect(closed.featuresUntil).toBeUndefined();
    expect(hasClubFeatures(closed, w.clock.now())).toBe(false);
    // A phone offline keeps the entitlement it was signed until that one runs out.
    expect(hasClubFeatures(open, w.clock.now())).toBe(true);
    expect(hasClubFeatures(open, Date.parse(open.featuresUntil!) + 1)).toBe(false);
    // Edits freeze; members still read everything.
    await expectCode(
      w.data.createProperty(w.as('pam'), club, { name: 'More', boundary: POLYGON }),
      'club_inactive',
    );
    expect(await w.data.listProperties(w.as('pam'), club)).toHaveLength(1);
    expect(await w.data.listCompPlans(owner())).toEqual([]);
  });
});

describe('moving and listing grants', () => {
  it('moves its end: the old end is dropped, the new one is what lapses', async () => {
    await grant(dayIn(5));
    await grant(dayIn(20));
    expect(await w.data.listCompPlans(owner())).toEqual([
      { clubId: club, clubName: 'Pilot Lodge', paidThrough: compPaidThrough(dayIn(20)) },
    ]);
    w.clock.advance(7 * DAY_MS);
    expect(await w.data.endCompPlans(SERVICE)).toBe(0);
    expect((await subscription())?.status).toBe('active');
  });

  it('lists every open grant, the soonest to end first', async () => {
    const other = await w.provisionClub('Second Pilot', 'sal');
    await grant(dayIn(40));
    await grant(dayIn(15), other);
    expect((await w.data.listCompPlans(owner())).map((p) => p.clubName)).toEqual([
      'Second Pilot',
      'Pilot Lodge',
    ]);
  });
});

describe('Stripe and a pilot club', () => {
  it('a stale or unpaid Stripe event never ends the plan', async () => {
    await grant(dayIn(30));
    const sync = w.stripeSync(club, { status: 'canceled' });
    expect(await w.data.applyStripeEvent(SERVICE, sync)).toBe('other_subscription');
    expect(await subscription()).toMatchObject({ source: 'comp', status: 'active' });
  });

  it('a club that subscribes follows Stripe, and stays a pilot club for the metrics', async () => {
    await grant(dayIn(30));
    expect(await w.data.applyStripeEvent(SERVICE, w.stripeSync(club))).toBe('applied');
    const sub = await subscription();
    expect(sub).toMatchObject({ status: 'active', stripeSubscriptionId: `sub_${club}` });
    expect(sub?.source).toBeUndefined();
    const stored = await w.billingItem(club);
    expect(stored?.compGrantedAt).toEqual(expect.any(String));
    // Its grant still ends on its day (and is recorded), but the paid plan stays.
    w.clock.advance(31 * DAY_MS);
    expect(await w.data.endCompPlans(SERVICE)).toBe(1);
    expect(await subscription()).toMatchObject({
      status: 'active',
      stripeSubscriptionId: `sub_${club}`,
    });
    expect(await events('comp_ended', [dayIn(-1)])).toHaveLength(1);
  });
});

describe('comp_granted and comp_ended, exactly once', () => {
  it('records each once, with its last day, however often the grant or the sweep runs', async () => {
    const until = dayIn(3);
    const today = dayIn(0);
    await grant(until);
    await grant(until);
    expect(await events('comp_granted', [today])).toEqual([
      expect.objectContaining({
        event: 'comp_granted',
        until: compPaidThrough(until),
        internal: false,
        SK: `comp_granted#${club}#${compPaidThrough(until)}#service`,
      }),
    ]);
    const granted = (await events('comp_granted', [today]))[0]!;
    // A pilot club is never counted as paid or a trial: no interval, no Stripe events.
    expect(granted).not.toHaveProperty('interval');
    expect(granted).not.toHaveProperty('userHash');
    for (const stripe of ['trial_started', 'subscription_activated'] as const) {
      expect(await events(stripe, [today])).toEqual([]);
    }

    w.clock.advance(4 * DAY_MS);
    await w.data.endCompPlans(SERVICE);
    await w.data.endCompPlans(SERVICE);
    expect(await events('comp_ended', [until])).toEqual([
      expect.objectContaining({ ts: compPaidThrough(until), until: compPaidThrough(until) }),
    ]);
  });

  it('marks a club on the internal-accounts list as internal', async () => {
    w.internalAccounts.add(club);
    await grant(dayIn(3));
    expect(await events('comp_granted', [dayIn(0)])).toEqual([
      expect.objectContaining({ internal: true }),
    ]);
  });

  it('only the service sweeps', async () => {
    await expectCode(w.data.endCompPlans(owner()), 'forbidden');
  });
});
