/**
 * Whether the club's features are open (docs/SPEC.md "When a subscription lapses"): an entitled
 * subscription on a known plan. While they are frozen, admins make no property, zone or stand
 * edits, no invites and no roster additions, refused with club_inactive (a final answer the
 * clients already know). The mesh, chat, Ask for a Hand and reads never ask.
 */
import {
  ENTITLED_SUBSCRIPTION_STATUSES,
  type Entitlement,
  entitlementFor,
  isEntitledStatus,
  type Plan,
  PlanSchema,
  type Subscription,
  SubscriptionSchema,
} from '@huntclub/shared';
import type { Actor } from '../actor';
import type { Access, ResourcelessPolicy } from '../authz';
import type { Ctx, TxItem } from '../db';
import { ClubDataError } from '../errors';
import { keys } from '../items';
import { authorizeClub, getEntity } from './common';

export interface OpenPlan {
  subscription: Subscription;
  plan: Plan;
}

/**
 * The club's subscription and plan while its features are open (an entitled status on a known
 * plan), else club_inactive. The one check for invites, roster additions and place edits.
 */
export async function openPlan(ctx: Ctx, clubId: string): Promise<OpenPlan> {
  const subscription = await getEntity(ctx, SubscriptionSchema, keys.subscription(clubId));
  if (!subscription || !isEntitledStatus(subscription.status)) {
    throw new ClubDataError('club_inactive');
  }
  const plan = await getEntity(ctx, PlanSchema, keys.plan(subscription.planId));
  if (!plan) throw new ClubDataError('club_inactive');
  return { subscription, plan };
}

/**
 * The club's entitlement as members' phones get it, signed (GET /clubs/:clubId/entitlement): open
 * (featuresUntil, paid through plus grace) only while openPlan is, so a signed token never opens
 * on a phone what the club API's writes refuse.
 */
export async function clubEntitlement(ctx: Ctx, clubId: string): Promise<Entitlement> {
  try {
    return entitlementFor(clubId, (await openPlan(ctx, clubId)).subscription);
  } catch (error) {
    if (!(error instanceof ClubDataError) || error.code !== 'club_inactive') throw error;
  }
  const { featuresUntil: _closed, ...closed } = entitlementFor(
    clubId,
    await getEntity(ctx, SubscriptionSchema, keys.subscription(clubId)),
  );
  return closed;
}

/**
 * openPlan for a person's write; undefined for the service (provisioning, seeds), which passes
 * it as it passes every rule.
 */
export async function callerPlan(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
): Promise<OpenPlan | undefined> {
  return actor.kind === 'service' ? undefined : openPlan(ctx, clubId);
}

/**
 * authorizeClub, then callerPlan: a write that freezes while the club's features are frozen.
 * Who may do it is answered first (forbidden before club_inactive).
 */
export async function authorizeOpenClub(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  policy: ResourcelessPolicy,
): Promise<{ access: Access; open: OpenPlan | undefined }> {
  const access = await authorizeClub(ctx, actor, clubId, policy);
  return { access, open: await callerPlan(ctx, actor, clubId) };
}

/** The plan's seat cap for seatChange (none for the service, or an unlimited plan). */
export const seatLimitOf = (open: OpenPlan | undefined): { seatLimit?: number } =>
  open?.plan.memberLimit === undefined ? {} : { seatLimit: open.plan.memberLimit };

/**
 * The transaction item that lands a roster write only while the subscription read is still
 * entitled and on the plan whose limit was read (a lapse or plan change meanwhile fails it).
 */
export function stillOpen(clubId: string, open: OpenPlan): TxItem {
  const statuses = Object.fromEntries(ENTITLED_SUBSCRIPTION_STATUSES.map((s, i) => [`:s${i}`, s]));
  return {
    check: keys.subscription(clubId),
    condition: `#status IN (${Object.keys(statuses).join(', ')}) AND planId = :planId`,
    names: { '#status': 'status' },
    values: { ...statuses, ':planId': open.subscription.planId },
  };
}
