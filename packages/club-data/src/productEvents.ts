/**
 * Product events (product order items 1 to 5): the one writer of the events in
 * @huntclub/shared/productEvents, into the shared club table (PRODUCT_EVENT_PREFIXES), each deleted
 * by DynamoDB TTL PRODUCT_EVENT_RETENTION_MS after it happened. The repositories call emitEvent
 * where each action happens; the club API calls recordActivity (accountEvents.ts) after every authenticated request
 * that succeeded.
 *
 * - Who: userHash, HMAC-SHA256 of the account's Cognito sub under the key the owner keeps in SSM
 *   (SecureString). No key set: no events at all (and nothing to delete).
 * - Exactly once: each event's item key is what makes it one action (its scope: the club, the
 *   invite, the pack, the day...), written with a condition, so a retried request finds it there
 *   and adds nothing. "First per club" events and the account's first request also write a marker
 *   in the same transaction.
 * - internal: the account or the club is on the internal-accounts list (subs, club ids), the
 *   account's email was internal when it was first seen (isInternalEmail: +uitest...), the account
 *   is an operator, or the club is internal (isInternalClub: Stripe test mode, operator-made).
 *   livemode: the club's Stripe subscription's, where it has one.
 * - Deletion (DELETE /me): every item with the account's userHash (its events and its marker) is
 *   on GSI1 under its userHash, and deleteUserEvents (accountEvents.ts) deletes them all, so nothing linkable to the
 *   account is left. Then account_created is never written again: the user pool no longer has it.
 *
 * - The service's events (SERVICE_EVENT_SCHEMAS: Stripe's billing events) have no account: no
 *   userHash, nothing on GSI1. club-data applyStripeEvent writes them in the same transaction as
 *   the subscription's fields (serviceEventRows), so a Stripe event replayed adds nothing.
 *
 * Recording an event never fails the action: any error goes to `onError` (its name only reaches
 * the logs). Nothing here logs an event, a userHash or an id.
 */
import { createHmac } from 'node:crypto';
import { SubscriptionSchema } from '@huntclub/shared';
import {
  PRODUCT_EVENT_RETENTION_MS,
  PRODUCT_EVENT_SCHEMAS,
  type ProductEventExtras,
  type ProductEventName,
  SERVICE_EVENT_SCHEMAS,
  type ServiceEventName,
} from '@huntclub/shared/productEvents';
import { utcDay } from '@huntclub/shared/siteAnalytics';
import type { Actor } from './actor';
import { isInternalClub } from './authz';
import {
  ConditionFailed,
  type Ctx,
  get,
  type Item,
  NOT_EXISTS,
  put,
  transact,
  TransactionFailed,
} from './db';
import { epochSeconds, gsi1Keys, keys } from './items';
import { getEntity } from './repository/common';
import { TTL_ATTRIBUTE } from './table';

/** What the user pool says about an account: its email, and when it was made. */
export interface UserProfile {
  readonly email?: string;
  readonly createdAt: string;
}

export interface ProductEventsOptions {
  /** The userHash key (SSM SecureString). Undefined: not set, no events. Never log it. */
  userKey: () => Promise<Uint8Array | undefined>;
  /** The internal accounts: Cognito subs, club ids and emails. */
  internalAccounts: () => Promise<ReadonlySet<string>>;
  /** The account in the user pool; null once it is deleted. Absent: no email, created now. */
  userProfile?: (userId: string) => Promise<UserProfile | null>;
  /** Recording failed (never the action). Given the error only. */
  onError: (error: unknown) => void;
}

/** The options plus this container's memory of what it has already recorded. */
export interface ProductEventsRuntime extends ProductEventsOptions {
  /** userHash → internal, for accounts whose marker is known to be written. */
  readonly accounts: Map<string, boolean>;
  /** The club active days recorded today (`clubId#userHash`), and that day. */
  readonly activeDays: { day: string; seen: Set<string> };
}

/** One event as an emitter describes it. */
export interface EventInput<E extends ProductEventName> {
  event: E;
  /** The account that acted. None (the service): nothing is recorded. */
  userId: string | undefined;
  /** Every event but account_created. */
  clubId?: string;
  /** When it happened (ISO): the action's own time, so a retry keys it the same. */
  at: string;
  /** What makes it one action, with the account: the same scope twice is one event. */
  scope: string;
  /** Only the club's first of its kind is counted (property_saved, stand_created). */
  firstPerClub?: boolean;
  /** The event's own livemode (a Checkout Session's), over the club subscription's. */
  livemode?: boolean;
  extras: ProductEventExtras<E>;
}

/** The account's userHash: HMAC-SHA256 of its sub under the owner's key. */
export const hashOf = (key: Uint8Array, userId: string) =>
  createHmac('sha256', key).update(userId).digest('hex');

/** When an event (or its marker) is deleted: the retention after it happened. */
const expiryOf = (at: string) =>
  epochSeconds(new Date(Date.parse(at) + PRODUCT_EVENT_RETENTION_MS));

/** On GSI1 under the account's userHash, so its deletion finds it. */
const ofUser = (userHash: string, sortKey: string) => gsi1Keys.eventUser(userHash, sortKey);

/** The account's internal flag from its email (its marker), or false where none is known. */
export async function accountInternal(ctx: Ctx, events: ProductEventsRuntime, userHash: string) {
  const known = events.accounts.get(userHash);
  if (known !== undefined) return known;
  const marker = await get(ctx, keys.eventAccount(userHash));
  if (marker) events.accounts.set(userHash, marker.internal === true);
  return marker?.internal === true;
}

/** `internal` and, for a club with a Stripe subscription, `livemode`. */
async function flagsOf(
  ctx: Ctx,
  events: ProductEventsRuntime,
  who: { userId: string; userHash: string; clubId: string | undefined },
): Promise<{ internal: boolean; livemode?: boolean }> {
  const [listed, operators, byEmail] = await Promise.all([
    events.internalAccounts(),
    ctx.operators(),
    accountInternal(ctx, events, who.userHash),
  ]);
  const user = byEmail || listed.has(who.userId) || operators.has(who.userId);
  if (who.clubId === undefined) return { internal: user };
  const [club, subscription] = await Promise.all([
    get(ctx, keys.club(who.clubId)),
    getEntity(ctx, SubscriptionSchema, keys.subscription(who.clubId)),
  ]);
  const createdBy = typeof club?.createdBy === 'string' ? club.createdBy : undefined;
  const internal =
    user || listed.has(who.clubId) || isInternalClub({ createdBy }, subscription, operators);
  const livemode = subscription?.livemode;
  return { internal, ...(livemode === undefined ? {} : { livemode }) };
}

/** Writes the event (and its marker), unless it is there already: false then. */
async function writeOnce(ctx: Ctx, row: Item, marker: Item | undefined): Promise<boolean> {
  try {
    if (marker) {
      await transact(ctx, [
        { put: marker, condition: NOT_EXISTS },
        { put: row, condition: NOT_EXISTS },
      ]);
    } else {
      await put(ctx, row, { condition: NOT_EXISTS });
    }
    return true;
  } catch (error) {
    if (error instanceof ConditionFailed || error instanceof TransactionFailed) return false;
    throw error;
  }
}

/** The event's item: its allow-listed fields (checked), its key, its index entry, its expiry. */
export async function write<E extends ProductEventName>(
  ctx: Ctx,
  events: ProductEventsRuntime,
  input: EventInput<E> & { userId: string },
  account?: { internal: boolean },
): Promise<boolean> {
  const key = await events.userKey();
  if (!key) return false;
  const userHash = hashOf(key, input.userId);
  const { clubId, at, event } = input;
  const flags = await flagsOf(ctx, events, { userId: input.userId, userHash, clubId });
  const record = PRODUCT_EVENT_SCHEMAS[event].parse({
    ts: at,
    event,
    ...(clubId === undefined ? {} : { clubId }),
    userHash,
    ...flags,
    ...(input.livemode === undefined ? {} : { livemode: input.livemode }),
    ...input.extras,
  });
  const expiresAt = expiryOf(at);
  const row = {
    ...record,
    ...keys.productEvent(utcDay(new Date(at)), event, input.scope, userHash),
    ...ofUser(userHash, `${at}#${event}`),
    [TTL_ATTRIBUTE]: expiresAt,
  };
  // The account's marker has no expiry: it stays until the account is deleted, so an account is
  // never counted as new twice.
  const marker = account
    ? { ...keys.eventAccount(userHash), ...ofUser(userHash, 'ACCOUNT'), internal: account.internal }
    : input.firstPerClub && clubId !== undefined
      ? { ...keys.eventOnce(clubId, event), [TTL_ATTRIBUTE]: expiresAt }
      : undefined;
  return writeOnce(ctx, row, marker);
}

/** Records one event once; never throws (a failure goes to onError). */
export async function emitEvent<E extends ProductEventName>(
  ctx: Ctx,
  input: EventInput<E>,
): Promise<void> {
  const { events } = ctx;
  const { userId } = input;
  if (!events || userId === undefined) return;
  try {
    await write(ctx, events, { ...input, userId });
  } catch (error) {
    events.onError(error);
  }
}

/** The acting account's id, or none for the service. */
export const actingUser = (actor: Actor) => (actor.kind === 'user' ? actor.userId : undefined);

/** An event only the club's first of its kind counts (property_saved, stand_created). */
export const emitFirstInClub = (
  ctx: Ctx,
  event: 'property_saved' | 'stand_created',
  actor: Actor,
  clubId: string,
  at: string,
) =>
  emitEvent(ctx, {
    event,
    userId: actingUser(actor),
    clubId,
    at,
    scope: clubId,
    firstPerClub: true,
    extras: {},
  });

/** Where an account's userHash ends a service event's sort key: no account acted. */
const SERVICE_ACTOR = 'service';

/** One of the service's events, as applyStripeEvent describes it. */
export interface ServiceEventInput<E extends ServiceEventName = ServiceEventName> {
  event: E;
  clubId: string;
  /** When it happened (ISO), from Stripe: the same action keys the same, whatever reports it. */
  at: string;
  /** What makes it one action (its Stripe subscription or invoice). */
  scope: string;
  /** The subscription's livemode: false (test mode) makes it internal. */
  livemode?: boolean;
  extras: ProductEventExtras<E>;
}

/**
 * The items of the service's events, for the caller to write (in its own transaction, each with
 * NOT_EXISTS: one already there is that same action). Internal: the club is on the
 * internal-accounts list or the subscription is test mode (isInternalClub; the webhook cannot read
 * the club item, so an operator-made live club is not seen). No events wired, no key, or a failure
 * (to onError): none, so the billing write goes ahead without them.
 */
export async function serviceEventRows(
  ctx: Ctx,
  inputs: readonly ServiceEventInput[],
): Promise<Item[]> {
  const { events } = ctx;
  if (!events || inputs.length === 0) return [];
  try {
    if (!(await events.userKey())) return [];
    const listed = await events.internalAccounts();
    return inputs.map(({ event, clubId, at, scope, livemode, extras }) => {
      const record = SERVICE_EVENT_SCHEMAS[event].parse({
        ts: at,
        event,
        clubId,
        internal: listed.has(clubId) || isInternalClub({}, { livemode }, new Set()),
        ...(livemode === undefined ? {} : { livemode }),
        ...extras,
      });
      return {
        ...record,
        ...keys.productEvent(utcDay(new Date(at)), event, scope, SERVICE_ACTOR),
        [TTL_ATTRIBUTE]: expiryOf(at),
      };
    });
  } catch (error) {
    events.onError(error);
    return [];
  }
}
