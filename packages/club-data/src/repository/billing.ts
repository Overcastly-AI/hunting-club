/**
 * Plans, subscriptions and Stripe events. Only the service (the Stripe webhook
 * Lambda) writes them; admins read their club's subscription; anyone reads active
 * plans (the checkout page shows them before sign-in).
 */
import { isDeepStrictEqual } from 'node:util';
import {
  type BillingInterval,
  checkoutOpenSince,
  ClubSchema,
  type Entitlement,
  type Plan,
  type PlanPut,
  PlanPutSchema,
  PlanSchema,
  isCompPlan,
  isEntitledStatus,
  isTerminalStatus,
  type StripeEvent,
  type StripeEventApply,
  type StripePayment,
  StripeEventApplySchema,
  StripeEventSchema,
  type StripeSubscription,
  StripeSubscriptionSchema,
  type Subscription,
  SubscriptionSchema,
  timestampSchema,
} from '@huntclub/shared';
import { z } from 'zod';
import type { Actor } from '../actor';
import {
  ConditionFailed,
  type Ctx,
  EXISTS,
  get,
  type Item,
  NOT_EXISTS,
  put,
  queryAll,
  transact,
  TransactionFailed,
  type TxItem,
  update,
} from '../db';
import { ClubDataError } from '../errors';
import { ATTR, GSI1, gsi1Keys, keys } from '../items';
import { PLACEHOLDER_PLANS } from '../plans';
import { actingUser, emitEvent, type ServiceEventInput, serviceEventRows } from '../productEvents';
import { clubEntitlement } from './openPlan';
import { authorizeClub, authorizeService, fromItem, getEntity, notFound, validate } from './common';
import { AccountSchema } from './users';

/** Active plans for everyone; the service also sees retired ones. */
export async function listPlans(ctx: Ctx, actor: Actor): Promise<Plan[]> {
  const items = await queryAll(ctx, {
    IndexName: GSI1,
    KeyConditionExpression: '#pk = :pk',
    ExpressionAttributeNames: { '#pk': ATTR.GPK },
    ExpressionAttributeValues: { ':pk': gsi1Keys.plansPartition() },
  });
  const plans = items.map((i) => fromItem(PlanSchema, i));
  return actor.kind === 'service' ? plans : plans.filter((p) => p.active);
}

/** Service only: creates or replaces a plan (config). */
export async function putPlan(ctx: Ctx, actor: Actor, input: PlanPut): Promise<Plan> {
  authorizeService(actor, 'writeBilling');
  const fields = validate(PlanPutSchema, input);
  const existing = await getEntity(ctx, PlanSchema, keys.plan(fields.id));
  const now = ctx.nowIso();
  const plan: Plan = { ...fields, createdAt: existing?.createdAt ?? now, updatedAt: now };
  await put(
    ctx,
    { ...keys.plan(plan.id), ...gsi1Keys.plan(plan.id), ...plan },
    {
      // Never overwrite a newer write than the one we read.
      condition: existing ? 'updatedAt = :seen' : NOT_EXISTS,
      ...(existing ? { values: { ':seen': existing.updatedAt } } : {}),
    },
  );
  return plan;
}

/** Service only: writes PLACEHOLDER_PLANS that don't exist yet (safe to re-run). */
export async function seedPlans(ctx: Ctx, actor: Actor): Promise<void> {
  authorizeService(actor, 'writeBilling');
  const stored = new Map((await listPlans(ctx, actor)).map((p) => [p.id, p]));
  for (const plan of PLACEHOLDER_PLANS) {
    // New plans, and stored ones whose fields changed (e.g. prices added).
    const current = stored.get(plan.id);
    const { createdAt: _c, updatedAt: _u, ...fields } = current ?? { createdAt: '', updatedAt: '' };
    if (!current || !isDeepStrictEqual(fields, validate(PlanPutSchema, plan))) {
      await putPlan(ctx, actor, plan);
    }
  }
}

export async function getSubscription(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
): Promise<Subscription | null> {
  await authorizeClub(ctx, actor, clubId, 'readSubscription');
  return (await getEntity(ctx, SubscriptionSchema, keys.subscription(clubId))) ?? null;
}

/** Any member: whether club features are open (cached by phones for offline use). */
export async function getEntitlement(ctx: Ctx, actor: Actor, clubId: string): Promise<Entitlement> {
  await authorizeClub(ctx, actor, clubId, 'readEntitlement');
  return clubEntitlement(ctx, clubId);
}

/** The club an admin may buy a subscription for (Stripe Checkout). */
export async function getBillableClub(ctx: Ctx, actor: Actor, clubId: string) {
  await authorizeClub(ctx, actor, clubId, 'manageBilling');
  const club = await getEntity(ctx, ClubSchema, keys.club(clubId));
  if (!club) throw notFound();
  return club;
}

/** The club item's own trial mark (set with the creator's, claimTrial). */
const ClubTrialSchema = ClubSchema.pick({ createdBy: true }).extend({
  trialUsedAt: timestampSchema.optional(),
});

/**
 * The free trial (CLUB_PRICING.trialDays) is once per club and once per account that created it.
 * It counts as used when a Checkout starts with it (claimTrial), not when Stripe reports it: the
 * club API makes every Checkout, so no trial gets past it, however many Checkouts are left open or
 * clubs made. A club that has any subscription (a trial or plan began, even one since canceled)
 * gets none; until then, a Checkout left unfinished keeps the trial for that same club.
 */
async function trialState(ctx: Ctx, clubId: string) {
  const item = await get(ctx, keys.club(clubId));
  if (!item) throw notFound();
  const club = fromItem(ClubTrialSchema, item);
  const [subscription, creator] = await Promise.all([
    get(ctx, keys.subscription(clubId)),
    club.createdBy ? getEntity(ctx, AccountSchema, keys.user(club.createdBy)) : undefined,
  ]);
  const claimedFor = creator?.trialClubId;
  const offered =
    subscription === undefined &&
    (claimedFor !== undefined ? claimedFor === clubId : club.trialUsedAt === undefined);
  return { offered, createdBy: club.createdBy };
}

/** Admins: whether the club's next Checkout starts with the free trial (the Billing page's words). */
export async function trialAvailable(ctx: Ctx, actor: Actor, clubId: string): Promise<boolean> {
  await authorizeClub(ctx, actor, clubId, 'manageBilling');
  return (await trialState(ctx, clubId)).offered;
}

/**
 * Admins, as Checkout starts: takes the club's free trial if it is still offered (trialState),
 * marking the club and its creator in one transaction, so two Checkouts at once can't both take
 * one for different clubs. False: this Checkout starts without a trial.
 */
export async function claimTrial(ctx: Ctx, actor: Actor, clubId: string): Promise<boolean> {
  await authorizeClub(ctx, actor, clubId, 'manageBilling');
  const { offered, createdBy } = await trialState(ctx, clubId);
  if (!offered) return false;
  const now = ctx.nowIso();
  try {
    await transact(ctx, [
      { check: keys.subscription(clubId), condition: NOT_EXISTS },
      {
        update: keys.club(clubId),
        set: 'SET trialUsedAt = if_not_exists(trialUsedAt, :now)',
        // With a creator, their mark is the guard (a retry for this club passes); without, the club's.
        condition: createdBy ? EXISTS : `${EXISTS} AND attribute_not_exists(trialUsedAt)`,
        values: { ':now': now },
      },
      ...(createdBy
        ? [
            {
              update: keys.user(createdBy),
              set: 'SET userId = :userId, trialClubId = :clubId, trialUsedAt = if_not_exists(trialUsedAt, :now)',
              condition: 'attribute_not_exists(trialClubId) OR trialClubId = :clubId',
              values: { ':userId': createdBy, ':clubId': clubId, ':now': now },
            },
          ]
        : []),
    ]);
  } catch (e) {
    if (e instanceof TransactionFailed) return false;
    throw e;
  }
  return true;
}

/** The club item's mark of its last Checkout's start (claimCheckout). */
const ClubCheckoutSchema = z.object({ checkoutStartedAt: timestampSchema.optional() });

/** Admins: when the club's last Checkout started (claimCheckout), if one ever did. */
export async function checkoutStartedAt(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
): Promise<string | undefined> {
  await authorizeClub(ctx, actor, clubId, 'manageBilling');
  const item = await get(ctx, keys.club(clubId));
  if (!item) throw notFound();
  return fromItem(ClubCheckoutSchema, item).checkoutStartedAt;
}

/**
 * Admins, as Checkout starts: marks the club's Checkout started now, unless another is still open
 * (isCheckoutOpen: started within CHECKOUT_OPEN_MINUTES), refused with `checkout_open`. One
 * conditional write, so two Checkouts at once (two tabs, a double click) can't both pass and
 * charge the club twice before Stripe's webhook lands. Returns the mark (releaseCheckout's key).
 */
export async function claimCheckout(ctx: Ctx, actor: Actor, clubId: string): Promise<string> {
  await authorizeClub(ctx, actor, clubId, 'manageBilling');
  const now = ctx.nowIso();
  try {
    await update(ctx, keys.club(clubId), 'SET #at = :now', {
      names: { '#at': 'checkoutStartedAt' },
      values: { ':now': now, ':since': checkoutOpenSince(now) },
      condition: `${EXISTS} AND (attribute_not_exists(#at) OR #at <= :since)`,
    });
  } catch (e) {
    if (!(e instanceof ConditionFailed)) throw e;
    if (!(await get(ctx, keys.club(clubId)))) throw notFound();
    throw new ClubDataError('checkout_open', 'a Checkout for this club is still open');
  }
  return now;
}

/**
 * Admins: a Checkout claimed at `startedAt` that Stripe never made (it failed): the club may
 * start another at once. Only that claim is taken back, never a newer one.
 */
export async function releaseCheckout(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  startedAt: string,
): Promise<void> {
  await authorizeClub(ctx, actor, clubId, 'manageBilling');
  try {
    await update(ctx, keys.club(clubId), 'REMOVE #at', {
      names: { '#at': 'checkoutStartedAt' },
      values: { ':at': startedAt },
      condition: '#at = :at',
    });
  } catch (e) {
    // A newer claim (or none): nothing of this one is left to take back.
    if (!(e instanceof ConditionFailed)) throw e;
  }
}

/** A Stripe Checkout the club API just made (checkout_started). */
export interface CheckoutStarted {
  /** Stripe's Checkout Session id: one event per session. */
  sessionId: string;
  /** Where it was started from, as checkoutSource keeps it. */
  source: string;
  interval: BillingInterval;
  /** The session's livemode (false in test mode). */
  livemode: boolean;
}

/**
 * Admins, once Stripe made their Checkout (product order item 3): checkout_started, with its
 * source, interval and livemode. Recording never fails the Checkout.
 */
export async function recordCheckoutStarted(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  input: CheckoutStarted,
): Promise<void> {
  await authorizeClub(ctx, actor, clubId, 'manageBilling');
  await emitEvent(ctx, {
    event: 'checkout_started',
    userId: actingUser(actor),
    clubId,
    at: ctx.nowIso(),
    scope: input.sessionId,
    livemode: input.livemode,
    extras: { source: input.source, interval: input.interval },
  });
}

/**
 * - `applied`: the club follows this event's subscription, now at its latest state.
 * - `other_subscription`: recorded on its own subscription, but the club follows another
 *   one (a stale or duplicate subscription must never change an active club).
 * - `duplicate`: this event id was processed before; nothing changed.
 */
export type ApplyStripeEventResult = 'applied' | 'other_subscription' | 'duplicate';

/**
 * The club's billing item: the subscription the club follows (or its complimentary plan,
 * compPlans.ts), plus every Stripe subscription ever synced for the club (a club can end up with
 * two, e.g. Checkout completed twice, or a new subscription after the old one ended).
 */
export const ClubBillingSchema = SubscriptionSchema.extend({
  stripeSubscriptionIds: StripeSubscriptionSchema.shape.stripeSubscriptionId.array().optional(),
  /**
   * When an operator first gave the club a complimentary plan: a pilot club (product order item
   * 9), kept when a Stripe subscription follows, so "pilot to paid" can be counted for good.
   */
  compGrantedAt: timestampSchema.optional(),
});
export type ClubBilling = z.infer<typeof ClubBillingSchema>;

/** Every Stripe subscription id a club billing item refers to (older items list none). */
export const knownSubscriptionIds = (billing: ClubBilling): string[] => [
  ...new Set(
    [billing.stripeSubscriptionId, ...(billing.stripeSubscriptionIds ?? [])].filter(
      (id) => id !== undefined,
    ),
  ),
];

/** Counter on the club billing item, bumped by every write (optimistic locking). */
const VERSION = 'billingVersion';

/** The club's billing item as stored, and its version (0: none, or written before the counter). */
export async function readClubBilling(
  ctx: Ctx,
  clubId: string,
): Promise<{ billing: ClubBilling | undefined; version: number }> {
  const item = await get(ctx, keys.subscription(clubId));
  return {
    billing: item && fromItem(ClubBillingSchema, item),
    version: Number(item?.[VERSION] ?? 0),
  };
}

/**
 * The transaction item that writes the club's billing item as `next`, only if it is unchanged
 * since it was read at `version` (none: only if there is still none), so two writers racing for
 * one club (a Stripe event, a grant, the comp-plans sweep) can't lose a write.
 */
export function putClubBilling(
  clubId: string,
  next: ClubBilling,
  read: { billing: ClubBilling | undefined; version: number },
): TxItem {
  return {
    put: { ...keys.subscription(clubId), ...next, [VERSION]: read.version + 1 },
    // Items written before the version counter have none (version 0).
    condition: read.billing
      ? `${VERSION} = :seen OR (attribute_not_exists(${VERSION}) AND :seen = :zero)`
      : NOT_EXISTS,
    ...(read.billing ? { values: { ':seen': read.version, ':zero': 0 } } : {}),
  };
}

/** An operator's complimentary plan that has not ended (compPlans.ts): a Stripe event never ends it. */
export const isOpenCompPlan = (billing: ClubBilling | undefined): billing is ClubBilling =>
  billing !== undefined && isCompPlan(billing) && isEntitledStatus(billing.status);

/** How far a subscription unlocks club features: paying or trialing, in grace, or not. */
const strength = (s: Subscription) =>
  !isEntitledStatus(s.status) ? 0 : s.status === 'past_due' ? 1 : 2;

/**
 * Which of a club's subscriptions its billing state follows. The followed one stays
 * while nothing unlocks more (no flapping between two live subscriptions); otherwise
 * the strongest, then the one paid through latest. With none entitled, the club
 * follows the subscription that changed last (e.g. a new Checkout not yet paid).
 */
export function chooseClubSubscription(
  followedId: string | undefined,
  changed: StripeSubscription,
  all: readonly StripeSubscription[],
): StripeSubscription {
  const best = Math.max(...all.map(strength));
  if (best === 0) return changed;
  const followed = all.find((s) => s.stripeSubscriptionId === followedId);
  if (followed && strength(followed) === best) return followed;
  const paid = (s: Subscription) => (s.paidThrough ? Date.parse(s.paidThrough) : 0);
  return all.filter((s) => strength(s) === best).reduce((a, b) => (paid(b) > paid(a) ? b : a));
}

/**
 * The service's billing events one Stripe event makes (product order item 4), from what changed on
 * the subscription's own item (`previous` to `changed`) and the payment it reports. Each is keyed
 * by its subscription or invoice and dated by Stripe, so another Stripe event about the same
 * action finds it already there.
 * - trial_started: trialStartedAt first set. subscription_activated: firstPaidAt first set.
 * - subscription_renewed: a paid renewal invoice once it had paid before.
 * - payment_failed: each failed try at an invoice. subscription_canceled: status became canceled.
 */
function lifecycleEvents(
  previous: StripeSubscription | undefined,
  changed: StripeSubscription,
  payment: StripePayment | undefined,
  now: string,
): ServiceEventInput[] {
  const { clubId, livemode, interval, stripeSubscriptionId: subscription } = changed;
  const base = { clubId, ...(livemode === undefined ? {} : { livemode }) };
  const extras = interval === undefined ? {} : { interval };
  const reason = changed.cancelReason;
  const failed = payment?.outcome === 'failed' ? payment : undefined;
  const renewed = payment?.outcome === 'paid' && payment.renewal && previous?.firstPaidAt;
  const all: (Omit<ServiceEventInput, 'clubId' | 'livemode'> | false)[] = [
    !previous?.trialStartedAt &&
      !!changed.trialStartedAt && {
        event: 'trial_started',
        at: changed.trialStartedAt,
        scope: subscription,
        extras,
      },
    !previous?.firstPaidAt &&
      !!changed.firstPaidAt && {
        event: 'subscription_activated',
        at: changed.firstPaidAt,
        scope: subscription,
        extras,
      },
    !!renewed && {
      event: 'subscription_renewed',
      at: payment.at,
      scope: payment.invoiceId,
      extras,
    },
    !!failed && {
      event: 'payment_failed',
      at: failed.at,
      scope: `${failed.invoiceId}#${failed.attempt}`,
      extras: { ...extras, attempt: failed.attempt },
    },
    changed.status === 'canceled' &&
      previous?.status !== 'canceled' && {
        event: 'subscription_canceled',
        at: changed.canceledAt ?? now,
        scope: subscription,
        extras: { ...extras, ...(reason ? { reason } : {}) },
      },
  ];
  return all.filter((e) => e !== false).map((e) => ({ ...base, ...e }));
}

/** An item's key as one string (the events a transaction found already written). */
export const keyOf = (item: Item) => JSON.stringify([item[ATTR.PK], item[ATTR.SK]]);

/** Retries when another write for the same club committed between our read and write. */
export const MAX_BILLING_ATTEMPTS = 5;
/** The billing items in applyStripeEvent's transaction, before its events. */
const BILLING_TX_ITEMS = 3;

/**
 * Service only (Stripe webhook). In ONE transaction (all commit or none): records the
 * event id, stores the event's subscription state on that subscription's own item,
 * points the club's billing item at the subscription it should follow
 * (chooseClubSubscription), and writes the billing events it makes (lifecycleEvents). A
 * repeated event id changes nothing ('duplicate'). firstPaidAt is set from the first paid
 * payment and never moved; the other lifecycle fields follow Stripe.
 *
 * Order: the webhook re-fetches the subscription from Stripe for every event, so the
 * latest state wins whatever order events arrive in; and a subscription that reached
 * a terminal status (canceled, incomplete_expired) never goes back, so a slow event
 * carrying an older state can't revive it. The club item is written only if it is
 * unchanged since we read it (version counter), so two events racing for one club
 * can't lose a write.
 *
 * A complimentary plan that has not ended (compPlans.ts) stays the club's plan unless the
 * subscription the club would follow unlocks club features (a club that subscribed): a stale or
 * unpaid Stripe subscription never ends a pilot club's plan. Either way the club's first grant
 * (compGrantedAt) is kept.
 *
 * Every item it touches is in a billing partition (PARTITION_PREFIXES), because the
 * webhook's IAM policy allows nothing else (and only Get/Put/Update/ConditionCheck).
 * So it cannot check that the club or plan exists: the club id comes from metadata
 * our provisioning Lambda put on the Stripe subscription, and a subscription on an
 * unknown plan admits no one (redeemInvite treats it as club_inactive).
 */
export async function applyStripeEvent(
  ctx: Ctx,
  actor: Actor,
  input: StripeEventApply,
): Promise<ApplyStripeEventResult> {
  authorizeService(actor, 'writeBilling');
  const { eventId, payment, ...fields } = validate(StripeEventApplySchema, input);
  const conflict = () =>
    new ClubDataError('conflict', 'Stripe subscription belongs to another club');
  /** Billing events a cancelled attempt found already written (another Stripe event's). */
  const recorded = new Set<string>();
  for (let attempt = 1; ; attempt++) {
    if (await get(ctx, keys.stripeEvent(eventId))) return 'duplicate';
    const [read, ownItem] = await Promise.all([
      readClubBilling(ctx, fields.clubId),
      get(ctx, keys.stripeSubscription(fields.stripeSubscriptionId)),
    ]);
    // A Stripe subscription belongs to exactly one club.
    if (ownItem && ownItem.clubId !== fields.clubId) throw conflict();
    const { billing } = read;
    const stateOf = async (id: string, item?: Item): Promise<StripeSubscription | undefined> => {
      const stored = item ?? (await get(ctx, keys.stripeSubscription(id)));
      const parsed = stored && StripeSubscriptionSchema.safeParse(stored);
      if (parsed?.success) return parsed.data;
      // Items synced before per-subscription state only hold the club id; the club
      // item still has the state of the subscription it follows.
      return billing?.stripeSubscriptionId === id
        ? StripeSubscriptionSchema.parse(billing)
        : undefined;
    };

    const now = ctx.nowIso();
    const previous = await stateOf(fields.stripeSubscriptionId, ownItem);
    const stale = previous && isTerminalStatus(previous.status) && !isTerminalStatus(fields.status);
    const firstPaidAt =
      previous?.firstPaidAt ?? (payment?.outcome === 'paid' ? payment.at : undefined);
    const changed: StripeSubscription = stale
      ? previous
      : {
          ...fields,
          ...(firstPaidAt ? { firstPaidAt } : {}),
          createdAt: previous?.createdAt ?? now,
          updatedAt: now,
        };
    const eventRows = stale
      ? []
      : (await serviceEventRows(ctx, lifecycleEvents(previous, changed, payment, now))).filter(
          (row) => !recorded.has(keyOf(row)),
        );

    const ids = [...(billing ? knownSubscriptionIds(billing) : []), changed.stripeSubscriptionId];
    const others = await Promise.all(
      [...new Set(ids)]
        .filter((id) => id !== changed.stripeSubscriptionId)
        .map((id) => stateOf(id)),
    );
    const all = [changed, ...others.filter((s) => s !== undefined)];
    const chosen = chooseClubSubscription(billing?.stripeSubscriptionId, changed, all);
    const keepComp = isOpenCompPlan(billing) && !isEntitledStatus(chosen.status);
    const stripeSubscriptionIds = [...new Set(ids)];
    const pilot = billing?.compGrantedAt ? { compGrantedAt: billing.compGrantedAt } : {};
    const next: ClubBilling =
      keepComp && billing
        ? { ...billing, stripeSubscriptionIds, updatedAt: now }
        : {
            ...chosen,
            ...pilot,
            createdAt: billing?.createdAt ?? now,
            updatedAt: now,
            stripeSubscriptionIds,
          };
    try {
      await transact(ctx, [
        { put: { ...keys.stripeEvent(eventId), eventId, processedAt: now }, condition: NOT_EXISTS },
        {
          put: { ...keys.stripeSubscription(changed.stripeSubscriptionId), ...changed },
          condition: `${NOT_EXISTS} OR clubId = :clubId`,
          values: { ':clubId': fields.clubId },
        },
        putClubBilling(fields.clubId, next, read),
        ...eventRows.map((row) => ({ put: row, condition: NOT_EXISTS })),
      ]);
    } catch (e) {
      if (!(e instanceof TransactionFailed)) throw e;
      if (e.failed.has(0)) return 'duplicate';
      if (e.failed.has(1)) throw conflict();
      // An event already there is that same action, reported by another Stripe event.
      eventRows.forEach((row, i) => {
        if (e.failed.has(BILLING_TX_ITEMS + i)) recorded.add(keyOf(row));
      });
      if (attempt >= MAX_BILLING_ATTEMPTS) throw e;
      continue;
    }
    return next.stripeSubscriptionId === changed.stripeSubscriptionId
      ? 'applied'
      : 'other_subscription';
  }
}

/** Service only: whether an event was processed (webhook diagnostics). */
export async function getStripeEvent(
  ctx: Ctx,
  actor: Actor,
  eventId: string,
): Promise<StripeEvent | undefined> {
  authorizeService(actor, 'readStripeEvents');
  return getEntity(ctx, StripeEventSchema, keys.stripeEvent(eventId));
}
