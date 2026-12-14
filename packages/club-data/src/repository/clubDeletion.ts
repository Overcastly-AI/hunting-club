/** Delete club: the club and everything it owns, by the service or by one of its own people. */
import { planKeepsClub, SubscriptionSchema } from '@huntclub/shared';
import { BatchWriteCommand } from '@aws-sdk/lib-dynamodb';
import type { Actor } from '../actor';
import { requireUser } from '../authz';
import { ClubDataError } from '../errors';
import { type Ctx, queryAll, removeIfExists } from '../db';
import { ATTR, GSI1, gsi1Keys, keys, type Key } from '../items';
import { removeClubPackFiles } from '../packFiles';
import { authorizeClub, authorizeService, getEntity, notFound } from './common';
import { ClubBillingSchema, knownSubscriptionIds } from './clubBilling';

/**
 * Every item a club owns: its partition (members, places, harvests, packs, counters, …) and its
 * invites, with the club item's own key last; and its billing items, which live outside the club
 * partition. Undefined when there is no such club.
 */
async function clubItemKeys(
  ctx: Ctx,
  clubId: string,
): Promise<{ owned: Key[]; billing: Key[] } | undefined> {
  const partition = await queryAll(ctx, {
    KeyConditionExpression: '#pk = :pk',
    ExpressionAttributeNames: { '#pk': ATTR.PK },
    ExpressionAttributeValues: { ':pk': keys.clubPartition(clubId)[ATTR.PK] },
  });
  const clubSk = keys.club(clubId)[ATTR.SK];
  if (!partition.some((i) => i[ATTR.SK] === clubSk)) return undefined;
  const invites = await queryAll(ctx, {
    IndexName: GSI1,
    KeyConditionExpression: '#pk = :pk',
    ExpressionAttributeNames: { '#pk': ATTR.GPK },
    ExpressionAttributeValues: { ':pk': gsi1Keys.clubInvitesPartition(clubId) },
  });
  const subscription = await getEntity(ctx, ClubBillingSchema, keys.subscription(clubId));
  const billing = subscription
    ? [
        keys.subscription(clubId),
        ...knownSubscriptionIds(subscription).map((id) => keys.stripeSubscription(id)),
      ]
    : [];
  const owned = [...invites, ...partition]
    .map((i): Key => ({ [ATTR.PK]: String(i[ATTR.PK]), [ATTR.SK]: String(i[ATTR.SK]) }))
    // The club item last: a delete that fails on its way leaves the club to delete again.
    .sort((a, b) => Number(a[ATTR.SK] === clubSk) - Number(b[ATTR.SK] === clubSk));
  return { owned, billing };
}

/**
 * Deletes the club and everything it owns (members, places, invites, pack files, …): Delete club.
 *
 * - The service (provisioning, tests): in batches, its billing records too.
 * - One of its admins (DELETE /clubs/{id}): refused with `plan_active` while its plan still bills
 *   (planKeepsClub: canceled on Billing first; Stripe is never canceled here); then item by item,
 *   as deleteClubItems, its billing records kept.
 */
export async function deleteClub(ctx: Ctx, actor: Actor, clubId: string): Promise<void> {
  if (actor.kind !== 'service') {
    await authorizeClub(ctx, actor, clubId, 'deleteClub');
    const subscription = await getEntity(ctx, SubscriptionSchema, keys.subscription(clubId));
    if (planKeepsClub(subscription)) throw new ClubDataError('plan_active', PLAN_ACTIVE_REFUSAL);
    return deleteClubItems(ctx, clubId, requireUser(actor));
  }
  authorizeService(actor, 'deleteClub');
  const found = await clubItemKeys(ctx, clubId);
  if (!found) throw notFound();
  // Its map pack files first: a delete that fails on its way leaves the club to delete again.
  await removeClubPackFiles(ctx, clubId);
  await batchDelete(ctx, [...found.owned, ...found.billing]);
  // And again: a build that settled before its pack's item went uploaded after the first
  // (mapPacks.ts settle; one that settles later removes its own).
  await removeClubPackFiles(ctx, clubId);
}

/** What Delete club's refusal says (the clients show the shared words, clubEndRefusalWords). */
export const PLAN_ACTIVE_REFUSAL = "the club's plan is still on: cancel it on Billing first";

/**
 * A club deleted by one of its own people: by an admin (deleteClub), or with the account of its
 * last member (account.ts). Item by item (the club API may delete items, never batch-write them),
 * and its billing records stay (the club API never writes billing partitions; they name no person,
 * only Stripe's ids and the plan). `userId`'s own membership goes last, so a delete that fails on
 * its way leaves them able to send it again.
 */
export async function deleteClubItems(ctx: Ctx, clubId: string, userId: string): Promise<void> {
  const found = await clubItemKeys(ctx, clubId);
  // Its club item already gone (a delete that failed after it): only the membership is left.
  if (!found) return removeIfExists(ctx, keys.inClub(clubId, 'member', userId));
  const membership = keys.inClub(clubId, 'member', userId)[ATTR.SK];
  const owned = found.owned.filter((k) => k[ATTR.SK] !== membership);
  await removeClubPackFiles(ctx, clubId);
  for (const key of owned) await removeIfExists(ctx, key);
  await removeClubPackFiles(ctx, clubId);
  await removeIfExists(ctx, keys.inClub(clubId, 'member', userId));
}

/**
 * Bulk delete for a whole club (BatchWriteItem has no conditions; the club's
 * existence is checked above and nothing else may write a deleted club's items).
 */
async function batchDelete(ctx: Ctx, all: Key[]) {
  for (let i = 0; i < all.length; i += 25) {
    let pending: Record<string, unknown>[] = all
      .slice(i, i + 25)
      .map((Key) => ({ DeleteRequest: { Key } }));
    for (let attempt = 0; pending.length > 0; attempt++) {
      const out = await ctx.doc.send(
        new BatchWriteCommand({ RequestItems: { [ctx.table]: pending } }),
      );
      pending = out.UnprocessedItems?.[ctx.table] ?? [];
      if (pending.length > 0) await new Promise((r) => setTimeout(r, 25 * 2 ** attempt));
    }
  }
}
