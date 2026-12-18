// Whether a club's features are open, from its subscription: the one rule the club API signs
// (entitlementFor) and the admin's Billing and Needs you read (clubPlanState). No schema library
// here (the wire shape is api.ts's EntitlementSchema), so the web admin's first render can use it.
import type { Entitlement } from './api/api';
import type { Subscription } from './club/club';
import { isEntitledStatus } from './enums';
import { DAY_MS } from './time';

/**
 * Days club features stay open after the paid-through date (SPEC "When a
 * subscription lapses"). PLACEHOLDER until the owner picks the grace period.
 */
export const ENTITLEMENT_GRACE_DAYS = 14;

/**
 * Whether club-only features are open at `now`: until `featuresUntil` (ISO from the API,
 * or epoch ms as cached on a phone). Safety and mesh features never call this.
 */
export function hasClubFeatures(
  entitlement: { featuresUntil?: string | number | null | undefined } | null | undefined,
  now: Date | number,
): boolean {
  const until = entitlement?.featuresUntil;
  if (until === undefined || until === null) return false;
  return +now < (typeof until === 'number' ? until : Date.parse(until));
}

type PlanFields = Pick<Subscription, 'status' | 'paidThrough'>;

/** When a subscription's club features close: paid through plus the grace days, if entitled. */
function featuresUntilOf({ status, paidThrough }: PlanFields): string | undefined {
  if (!paidThrough || !isEntitledStatus(status)) return undefined;
  return new Date(Date.parse(paidThrough) + ENTITLEMENT_GRACE_DAYS * DAY_MS).toISOString();
}

/** The one rule turning a subscription into an entitlement (used by the API). */
export function entitlementFor(clubId: string, subscription: PlanFields | undefined): Entitlement {
  if (!subscription) return { clubId };
  const { status, paidThrough } = subscription;
  const featuresUntil = featuresUntilOf(subscription);
  return {
    clubId,
    status,
    ...(paidThrough ? { paidThrough } : {}),
    ...(featuresUntil ? { featuresUntil } : {}),
  };
}

/**
 * Where a club stands on its plan, from the admin's view of its subscription: `open` while
 * club features are (the same rule as the entitlement the club service checks), `none` before
 * the club ever checked out (the free trial is on offer), `lapsed` after it ended.
 */
export type ClubPlanState = 'open' | 'none' | 'lapsed';

export function clubPlanState(
  subscription: PlanFields | null | undefined,
  now: Date | number,
): ClubPlanState {
  if (!subscription) return 'none';
  return hasClubFeatures({ featuresUntil: featuresUntilOf(subscription) }, now) ? 'open' : 'lapsed';
}
