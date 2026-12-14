/**
 * Plans, subscriptions and the one free trial (Checkout: checkout.ts; Stripe events:
 * stripeEvents.ts). Only the service (the Stripe webhook Lambda) writes them; admins read their club's subscription; anyone reads active
 * plans (the checkout page shows them before sign-in).
 */
import { isDeepStrictEqual } from 'node:util';
import {
  ClubSchema,
  type Entitlement,
  type Plan,
  type PlanPut,
  PlanPutSchema,
  PlanSchema,
  type Subscription,
  SubscriptionSchema,
  timestampSchema,
} from '@huntclub/shared';
import type { Actor } from '../actor';
import {
  type Ctx,
  EXISTS,
  get,
  NOT_EXISTS,
  put,
  queryAll,
  transact,
  TransactionFailed,
} from '../db';
import { ATTR, GSI1, gsi1Keys, keys } from '../items';
import { PLACEHOLDER_PLANS } from '../plans';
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
