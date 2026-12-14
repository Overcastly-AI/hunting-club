/**
 * Stripe events (the Stripe webhook Lambda, service only): each one applied once, in one
 * transaction with the club's billing item and the billing events it makes.
 */
import {
  isEntitledStatus,
  isTerminalStatus,
  type StripeEvent,
  type StripeEventApply,
  type StripePayment,
  StripeEventApplySchema,
  StripeEventSchema,
  type StripeSubscription,
  StripeSubscriptionSchema,
} from '@huntclub/shared';
import type { Actor } from '../actor';
import {
  type Ctx,
  get,
  type Item,
  NOT_EXISTS,
  transact,
  TransactionFailed,
  type TxItem,
} from '../db';
import { ClubDataError } from '../errors';
import { keys } from '../items';
import { serviceEventRows } from '../productEvents';
import {
  chooseClubSubscription,
  type ClubBilling,
  isOpenCompPlan,
  keyOf,
  knownSubscriptionIds,
  MAX_BILLING_ATTEMPTS,
  putClubBilling,
  readClubBilling,
} from './clubBilling';
import { authorizeService, getEntity, validate } from './common';
import { lifecycleEvents } from './lifecycleEvents';

/**
 * - `applied`: the club follows this event's subscription, now at its latest state.
 * - `other_subscription`: recorded on its own subscription, but the club follows another
 *   one (a stale or duplicate subscription must never change an active club).
 * - `duplicate`: this event id was processed before; nothing changed.
 */
export type ApplyStripeEventResult = 'applied' | 'other_subscription' | 'duplicate';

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
  /** Billing events a cancelled attempt found already written (another Stripe event's). */
  const recorded = new Set<string>();
  for (let attempt = 1; ; attempt++) {
    if (await get(ctx, keys.stripeEvent(eventId))) return 'duplicate';
    const planned = await planAttempt(ctx, fields, payment, recorded);
    try {
      await transact(ctx, attemptItems(eventId, fields.clubId, planned));
    } catch (e) {
      if (!(e instanceof TransactionFailed)) throw e;
      if (e.failed.has(0)) return 'duplicate';
      if (e.failed.has(1)) throw subscriptionConflict();
      // An event already there is that same action, reported by another Stripe event.
      planned.eventRows.forEach((row, i) => {
        if (e.failed.has(BILLING_TX_ITEMS + i)) recorded.add(keyOf(row));
      });
      if (attempt >= MAX_BILLING_ATTEMPTS) throw e;
      continue;
    }
    return planned.next.stripeSubscriptionId === planned.changed.stripeSubscriptionId
      ? 'applied'
      : 'other_subscription';
  }
}

/** The billing items in applyStripeEvent's transaction, before its events. */
const BILLING_TX_ITEMS = 3;

/** The subscription fields a Stripe event carries (StripeEventApply without its id and payment). */
type StripeEventFields = Omit<StripeEventApply, 'eventId' | 'payment'>;

const subscriptionConflict = () =>
  new ClubDataError('conflict', 'Stripe subscription belongs to another club');

/** What one attempt writes: read at `read`, as of `now`. */
interface Attempt {
  read: Awaited<ReturnType<typeof readClubBilling>>;
  now: string;
  changed: StripeSubscription;
  next: ClubBilling;
  eventRows: Item[];
}

/**
 * A subscription's last synced state: its own item. Items synced before per-subscription state
 * only hold the club id; the club item still has the state of the subscription it follows.
 */
function subscriptionStates(ctx: Ctx, billing: ClubBilling | undefined) {
  return async (id: string, item?: Item): Promise<StripeSubscription | undefined> => {
    const stored = item ?? (await get(ctx, keys.stripeSubscription(id)));
    const parsed = stored && StripeSubscriptionSchema.safeParse(stored);
    if (parsed?.success) return parsed.data;
    return billing?.stripeSubscriptionId === id
      ? StripeSubscriptionSchema.parse(billing)
      : undefined;
  };
}

/**
 * The event's subscription as it will be stored: unchanged when it is `stale` (it reached a
 * terminal status, and the event carries a live one), firstPaidAt set once and never moved.
 */
function nextSubscriptionState(
  fields: StripeEventFields,
  payment: StripePayment | undefined,
  previous: StripeSubscription | undefined,
  now: string,
): { changed: StripeSubscription; stale: boolean } {
  const stale =
    previous !== undefined && isTerminalStatus(previous.status) && !isTerminalStatus(fields.status);
  if (stale) return { changed: previous, stale };
  const firstPaidAt =
    previous?.firstPaidAt ?? (payment?.outcome === 'paid' ? payment.at : undefined);
  const changed: StripeSubscription = {
    ...fields,
    ...(firstPaidAt ? { firstPaidAt } : {}),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };
  return { changed, stale };
}

/**
 * The club's billing item following `chosen`, unless an open complimentary plan stays (`chosen`
 * unlocks nothing); the club's first grant (compGrantedAt) is kept either way.
 */
function nextClubBilling(
  billing: ClubBilling | undefined,
  chosen: StripeSubscription,
  stripeSubscriptionIds: string[],
  now: string,
): ClubBilling {
  if (isOpenCompPlan(billing) && !isEntitledStatus(chosen.status))
    return { ...billing, stripeSubscriptionIds, updatedAt: now };
  const pilot = billing?.compGrantedAt ? { compGrantedAt: billing.compGrantedAt } : {};
  return {
    ...chosen,
    ...pilot,
    createdAt: billing?.createdAt ?? now,
    updatedAt: now,
    stripeSubscriptionIds,
  };
}

/** Reads the club and the event's subscription, and works out what this attempt writes. */
async function planAttempt(
  ctx: Ctx,
  fields: StripeEventFields,
  payment: StripePayment | undefined,
  recorded: ReadonlySet<string>,
): Promise<Attempt> {
  const [read, ownItem] = await Promise.all([
    readClubBilling(ctx, fields.clubId),
    get(ctx, keys.stripeSubscription(fields.stripeSubscriptionId)),
  ]);
  // A Stripe subscription belongs to exactly one club.
  if (ownItem && ownItem.clubId !== fields.clubId) throw subscriptionConflict();
  const { billing } = read;
  const stateOf = subscriptionStates(ctx, billing);
  const now = ctx.nowIso();
  const previous = await stateOf(fields.stripeSubscriptionId, ownItem);
  const { changed, stale } = nextSubscriptionState(fields, payment, previous, now);
  const eventRows = stale
    ? []
    : (await serviceEventRows(ctx, lifecycleEvents(previous, changed, payment, now))).filter(
        (row) => !recorded.has(keyOf(row)),
      );
  const ids = [
    ...new Set([...(billing ? knownSubscriptionIds(billing) : []), changed.stripeSubscriptionId]),
  ];
  const others = await Promise.all(
    ids.filter((id) => id !== changed.stripeSubscriptionId).map((id) => stateOf(id)),
  );
  const all = [changed, ...others.filter((s) => s !== undefined)];
  const chosen = chooseClubSubscription(billing?.stripeSubscriptionId, changed, all);
  return { read, now, changed, eventRows, next: nextClubBilling(billing, chosen, ids, now) };
}

/** One attempt's transaction: the event id, the subscription, the club, then its events. */
function attemptItems(eventId: string, clubId: string, planned: Attempt): TxItem[] {
  const { now, changed } = planned;
  return [
    { put: { ...keys.stripeEvent(eventId), eventId, processedAt: now }, condition: NOT_EXISTS },
    {
      put: { ...keys.stripeSubscription(changed.stripeSubscriptionId), ...changed },
      condition: `${NOT_EXISTS} OR clubId = :clubId`,
      values: { ':clubId': clubId },
    },
    putClubBilling(clubId, planned.next, planned.read),
    ...planned.eventRows.map((row) => ({ put: row, condition: NOT_EXISTS })),
  ];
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
