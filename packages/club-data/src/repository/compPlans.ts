/**
 * Complimentary club plans (product order item 9): an operator gives a pilot club the club plan
 * free until a day they pick, with no Stripe charge and no card. The grant is the club's billing
 * item itself (club_standard, source comp, active, paid through that day's end), so openPlan, the
 * signed entitlement and its grace days treat it as a paid plan; the hourly sweep (endCompPlans)
 * then cancels it after its last day, the normal lapse. Each open grant has an end item
 * (keys.compPlanEnd), so the sweep and the Operator area find them with one Query.
 *
 * Only operators grant (authz authorizeOperator); a club admin cannot, of their own club or any
 * other. The writes are in billing partitions, which the club API may never write: the comp-plans
 * Lambda runs them (the club API asks it, for an operator's request), as the Stripe webhook runs
 * Stripe's. Events: comp_granted and comp_ended (SERVICE_EVENT_SCHEMAS), in the same transaction,
 * never with an account (an operator's own events are internal and would hide the pilot clubs).
 */
import {
  ClubSchema,
  type CompPlan,
  type CompPlanGrant,
  CompPlanGrantSchema,
  compPaidThrough,
  compPlanRefusal,
  compSubscription,
  idSchema,
  timestampSchema,
} from '@huntclub/shared';
import { z } from 'zod';
import type { Actor } from '../actor';
import { authorizeOperator, requireUser } from '../authz';
import {
  type Ctx,
  EXISTS,
  get,
  type Item,
  NOT_EXISTS,
  queryAll,
  transact,
  TransactionFailed,
  type TxItem,
} from '../db';
import { ClubDataError } from '../errors';
import { ATTR, COMP_PLAN_END, COMP_PLANS_PARTITION, keys } from '../items';
import { type ServiceEventInput, serviceEventRows } from '../productEvents';
import {
  type ClubBilling,
  isOpenCompPlan,
  keyOf,
  knownSubscriptionIds,
  MAX_BILLING_ATTEMPTS,
  putClubBilling,
  readClubBilling,
} from './clubBilling';
import { authorizeService, fromItem, getEntity, notFound, validate } from './common';

/** An open grant's end item: its club and its paidThrough. */
const CompPlanEndSchema = z.object({ clubId: idSchema, paidThrough: timestampSchema });
type CompPlanEnd = z.infer<typeof CompPlanEndSchema>;

/** The open grants' end items, soonest end first; with `endedBy`, only those ended by then. */
async function compPlanEnds(ctx: Ctx, endedBy?: string): Promise<CompPlanEnd[]> {
  const items = await queryAll(ctx, {
    KeyConditionExpression: endedBy
      ? '#pk = :pk AND #sk BETWEEN :from AND :to'
      : '#pk = :pk AND begins_with(#sk, :from)',
    ExpressionAttributeNames: { '#pk': ATTR.PK, '#sk': ATTR.SK },
    ExpressionAttributeValues: {
      ':pk': COMP_PLANS_PARTITION,
      ':from': COMP_PLAN_END,
      ...(endedBy ? { ':to': `${COMP_PLAN_END}${endedBy}` } : {}),
    },
  });
  return items.map((item) => fromItem(CompPlanEndSchema, item));
}

/** The event a grant or its end records: one per club and last day. */
const compEvent = (
  event: 'comp_granted' | 'comp_ended',
  { clubId, paidThrough }: CompPlanEnd,
  at: string,
): ServiceEventInput => ({
  event,
  clubId,
  at,
  scope: `${clubId}#${paidThrough}`,
  extras: { until: paidThrough },
});

/**
 * Runs one billing transaction (`attempt` builds it from a fresh read) with its event rows last,
 * each put only if it is not there: one that is, is that same action already recorded, dropped on
 * the next try. `attempt` answers `done` when there is nothing (left) to write. Any other failed
 * condition (the billing item changed under it) reads again, at most MAX_BILLING_ATTEMPTS times.
 */
async function commitWithEvents(
  ctx: Ctx,
  attempt: (recorded: ReadonlySet<string>) => Promise<{ items: TxItem[]; rows: Item[] } | 'done'>,
): Promise<void> {
  const recorded = new Set<string>();
  for (let tries = 1; ; tries++) {
    const built = await attempt(recorded);
    if (built === 'done') return;
    const rows = built.rows.filter((row) => !recorded.has(keyOf(row)));
    try {
      await transact(ctx, [
        ...built.items,
        ...rows.map((row) => ({ put: row, condition: NOT_EXISTS })),
      ]);
      return;
    } catch (error) {
      if (!(error instanceof TransactionFailed) || tries >= MAX_BILLING_ATTEMPTS) throw error;
      rows.forEach((row, i) => {
        if (error.failed.has(built.items.length + i)) recorded.add(keyOf(row));
      });
    }
  }
}

/**
 * Operators: whether the caller may grant one (the club API asks before it invokes the comp-plans
 * Lambda, which asks again); answers the operator's account, which the Lambda acts as.
 */
export async function authorizeCompGrant(ctx: Ctx, actor: Actor): Promise<string> {
  await authorizeOperator(actor, ctx.operators);
  return requireUser(actor);
}

/**
 * Operators: gives the club the club plan free through `until`'s end (UTC), or moves the end of
 * its open grant (comp_granted each time). Refused: a club already on a Stripe plan that unlocks
 * club features (conflict), a last day already past or more than COMP_PLAN.maxDays away
 * (invalid). The same grant again changes nothing. The club's Stripe customer and subscription
 * ids, if it had any, are kept (a later Checkout stays one customer).
 */
export async function grantCompPlan(
  ctx: Ctx,
  actor: Actor,
  input: CompPlanGrant,
): Promise<CompPlan> {
  await authorizeOperator(actor, ctx.operators);
  const { clubId, until } = validate(CompPlanGrantSchema, input);
  const paidThrough = compPaidThrough(until);
  const club = await getEntity(ctx, ClubSchema, keys.club(clubId));
  if (!club) throw notFound();
  await commitWithEvents(ctx, async () => {
    const read = await readClubBilling(ctx, clubId);
    const { billing } = read;
    const refusal = compPlanRefusal(billing, paidThrough, ctx.now().getTime());
    if (refusal) throw new ClubDataError(refusal.code, refusal.message);
    const open = isOpenCompPlan(billing) ? billing : undefined;
    if (open?.paidThrough === paidThrough) return 'done';
    const now = ctx.nowIso();
    const ids = billing ? knownSubscriptionIds(billing) : [];
    const next: ClubBilling = {
      ...compSubscription(clubId, paidThrough, billing?.createdAt ?? now, now),
      ...(billing?.stripeCustomerId ? { stripeCustomerId: billing.stripeCustomerId } : {}),
      ...(ids.length > 0 ? { stripeSubscriptionIds: ids } : {}),
      compGrantedAt: billing?.compGrantedAt ?? now,
    };
    const end = { clubId, paidThrough };
    return {
      items: [
        putClubBilling(clubId, next, read),
        ...(open?.paidThrough
          ? [{ delete: keys.compPlanEnd(open.paidThrough, clubId), condition: EXISTS }]
          : []),
        { put: { ...keys.compPlanEnd(paidThrough, clubId), ...end }, condition: NOT_EXISTS },
      ],
      rows: await serviceEventRows(ctx, [compEvent('comp_granted', end, now)]),
    };
  });
  return { clubId, clubName: club.name, paidThrough };
}

/** Operators: the clubs on a complimentary plan that has not ended, the soonest to end first. */
export async function listCompPlans(ctx: Ctx, actor: Actor): Promise<CompPlan[]> {
  await authorizeOperator(actor, ctx.operators);
  const ends = await compPlanEnds(ctx);
  const plans = await Promise.all(
    ends.map(async ({ clubId, paidThrough }) => {
      const [{ billing }, club] = await Promise.all([
        readClubBilling(ctx, clubId),
        getEntity(ctx, ClubSchema, keys.club(clubId)),
      ]);
      // A club that subscribed through Stripe meanwhile is no longer on it.
      return isOpenCompPlan(billing) && billing.paidThrough === paidThrough
        ? [{ clubId, clubName: club?.name ?? null, paidThrough }]
        : [];
    }),
  );
  return plans.flat();
}

/**
 * Service only (the comp-plans Lambda, hourly): ends every grant whose last day has passed, the
 * normal lapse: its plan goes to canceled (club features close as a canceled subscription's do:
 * phones keep their signed entitlement until it runs out, then freeze; the mesh, chat, Ask for a
 * Hand and overdue alerts never ask), its end item goes, and comp_ended is recorded, dated the
 * grant's end, in one transaction. A club that moved to a Stripe plan meanwhile keeps it (its
 * grant still ends, and is recorded). Run twice, the second finds nothing. Answers how many ended.
 */
export async function endCompPlans(ctx: Ctx, actor: Actor): Promise<number> {
  authorizeService(actor, 'writeBilling');
  const ends = await compPlanEnds(ctx, ctx.nowIso());
  for (const end of ends) {
    await commitWithEvents(ctx, async () => {
      // Another sweep ended it first: its end item is gone.
      if (!(await get(ctx, keys.compPlanEnd(end.paidThrough, end.clubId)))) return 'done';
      const read = await readClubBilling(ctx, end.clubId);
      const { billing } = read;
      const ending = isOpenCompPlan(billing) && billing.paidThrough === end.paidThrough;
      const now = ctx.nowIso();
      return {
        items: [
          { delete: keys.compPlanEnd(end.paidThrough, end.clubId), condition: EXISTS },
          ...(ending
            ? [
                putClubBilling(
                  end.clubId,
                  { ...billing, status: 'canceled', canceledAt: end.paidThrough, updatedAt: now },
                  read,
                ),
              ]
            : []),
        ],
        rows: await serviceEventRows(ctx, [compEvent('comp_ended', end, end.paidThrough)]),
      };
    });
  }
  return ends.length;
}
