/**
 * The account's own product events (productEvents.ts): account_created and club_active_day from
 * the club API's authenticated requests (recordActivity), and the deletion of every event of an
 * account (Delete account, DELETE /me).
 */
import { isInternalEmail } from '@huntclub/shared/productEvents';
import { utcDay } from '@huntclub/shared/siteAnalytics';
import type { Actor } from './actor';
import { authorize, can, requireUser } from './authz';
import { type Ctx, get, queryAll, removeIfExists } from './db';
import { ATTR, GSI1, gsi1Keys, keys } from './items';
import { accountInternal, hashOf, type ProductEventsRuntime, write } from './productEvents';
import { accessTo } from './repository/common';

/**
 * account_created, once per account: on its first authenticated request, dated when the user pool
 * made it, with whether its email is internal (kept on its marker for its later events). An
 * account the user pool no longer has (deleted) is never recorded again.
 */
async function recordAccount(
  ctx: Ctx,
  events: ProductEventsRuntime,
  userId: string,
  userHash: string,
) {
  if (events.accounts.has(userHash)) return;
  if (await get(ctx, keys.eventAccount(userHash))) {
    await accountInternal(ctx, events, userHash);
    return;
  }
  const profile = events.userProfile
    ? await events.userProfile(userId)
    : { createdAt: ctx.nowIso() };
  if (profile === null) return;
  const listed = await events.internalAccounts();
  const internal = profile.email !== undefined && isInternalEmail(profile.email, listed);
  events.accounts.set(userHash, internal);
  try {
    const event = 'account_created';
    await write(
      ctx,
      events,
      { event, userId, at: profile.createdAt, scope: event, extras: {} },
      {
        internal,
      },
    );
  } catch (error) {
    events.accounts.delete(userHash);
    throw error;
  }
}

/**
 * club_active_day, at most once per account, club and UTC day (a conditional write), and only in a
 * club the account is an active member of: whatever route the request came by, one about another
 * club never counts there (security audit 2026-12-13: no club's activity is forged from outside).
 */
async function recordActiveDay(
  ctx: Ctx,
  events: ProductEventsRuntime,
  input: { actor: Actor; userId: string; userHash: string; clubId: string },
) {
  const at = ctx.nowIso();
  const day = utcDay(new Date(at));
  if (events.activeDays.day !== day) Object.assign(events.activeDays, { day, seen: new Set() });
  const seen = `${input.clubId}#${input.userHash}`;
  if (events.activeDays.seen.has(seen)) return;
  const { actor, userId, clubId } = input;
  if (!can(await accessTo(ctx, actor, clubId), 'readClub')) return;
  await write(ctx, events, {
    event: 'club_active_day',
    userId,
    clubId,
    at,
    scope: clubId,
    extras: {},
  });
  events.activeDays.seen.add(seen);
}

/**
 * An authenticated request that succeeded: the account's first (account_created) and, about a
 * club, the account's first that UTC day (club_active_day). Only a signed-in account has any
 * (not_authenticated otherwise); recording itself never throws.
 */
export async function recordActivity(ctx: Ctx, actor: Actor, clubId?: string): Promise<void> {
  const userId = requireUser(actor);
  const { events } = ctx;
  if (!events) return;
  try {
    const key = await events.userKey();
    if (!key) return;
    const userHash = hashOf(key, userId);
    await recordAccount(ctx, events, userId, userHash);
    if (clubId !== undefined) {
      await recordActiveDay(ctx, events, { actor, userId, userHash, clubId });
    }
  } catch (error) {
    events.onError(error);
  }
}

/** DynamoDB's own limit on items in one batch: how many deletes go at once. */
const DELETE_CONCURRENCY = 25;

/**
 * Deletes every product-event item of the account (its events and its marker): Delete account.
 * Fails loudly (the deletion is then sent again), unlike recording: nothing may be left behind.
 */
export async function deleteUserEvents(ctx: Ctx, userId: string): Promise<void> {
  const { events } = ctx;
  if (!events) return;
  const key = await events.userKey();
  if (!key) return;
  const userHash = hashOf(key, userId);
  const items = await queryAll(ctx, {
    IndexName: GSI1,
    KeyConditionExpression: '#pk = :pk',
    ExpressionAttributeNames: { '#pk': ATTR.GPK },
    ExpressionAttributeValues: { ':pk': gsi1Keys.eventUserPartition(userHash) },
  });
  for (let i = 0; i < items.length; i += DELETE_CONCURRENCY) {
    await Promise.all(
      items.slice(i, i + DELETE_CONCURRENCY).map((item) =>
        removeIfExists(ctx, {
          [ATTR.PK]: String(item[ATTR.PK]),
          [ATTR.SK]: String(item[ATTR.SK]),
        }),
      ),
    );
  }
  // By its key as well: the index may not have a marker written a moment ago yet.
  await removeIfExists(ctx, keys.eventAccount(userHash));
  events.accounts.delete(userHash);
}

/**
 * DELETE /me's last step, after the sign-in is gone: deletes the account's events again, for a
 * request that recorded one while the account was being deleted. Only the account itself.
 */
export async function deleteAccountEvents(ctx: Ctx, actor: Actor, userId: string): Promise<void> {
  authorize({ actor, membership: undefined, now: ctx.now() }, 'deleteAccount', { userId });
  await deleteUserEvents(ctx, userId);
}
