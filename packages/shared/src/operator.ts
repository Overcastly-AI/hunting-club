// The operator (the product owner) and what only they see: wire types of the club API's
// /operator routes, one source for the API (packages/api), its client and the web admin's
// Operator area. Who is an operator is decided by club-data's authz (isOperator), never here.
import { z } from 'zod';
import type { Subscription } from './club/club';
import { isCompPlan, isEntitledStatus } from './enums';
import { idSchema, timestampSchema } from './fields';
import { CLUB_STANDARD_PLAN_ID } from './pricing';
import { DAY_MS } from './time';
import { SHARE_REFS } from './shareLinks';
import { COUNTED_PATHS, PAGE_VIEW_LIMITS } from './site/siteAnalytics';
import { FORM_SOURCES, SITE_FORM_LIMITS } from './site/siteForms';

/** GET /operator/me: whether the signed-in account is an operator (the Operator area shows). */
export const OperatorStatusSchema = z.object({ operator: z.boolean() });
export type OperatorStatus = z.infer<typeof OperatorStatusSchema>;

/** Contact messages per page, newest first, and the query parameter that asks for the next. */
export const OPERATOR_PAGING = {
  pageSize: 25,
  cursorParam: 'cursor',
  /** An opaque cursor is never longer than this (a refused one is a 400). */
  cursorMax: 1024,
} as const;

/** A message the site's contact form stored (site-forms Lambda), as the operator reads it. */
export const ContactMessageRecordSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(SITE_FORM_LIMITS.nameMax),
  email: z.string().max(SITE_FORM_LIMITS.emailMax),
  message: z.string().max(SITE_FORM_LIMITS.messageMax),
  createdAt: timestampSchema,
});
export type ContactMessageRecord = z.infer<typeof ContactMessageRecordSchema>;

/** GET /operator/contact-messages: one page, and `next` to ask for the one after it. */
export const ContactMessagePageSchema = z.object({
  messages: z.array(ContactMessageRecordSchema),
  next: z.string().min(1).max(OPERATOR_PAGING.cursorMax).optional(),
});
export type ContactMessagePage = z.infer<typeof ContactMessagePageSchema>;

/** The cursor query parameter's own check (the club API refuses anything else as invalid). */
export const OperatorCursorSchema = z
  .string()
  .min(1)
  .max(OPERATOR_PAGING.cursorMax)
  .regex(/^[A-Za-z0-9_-]+$/);

/**
 * GET /operator/site-visits: the site's visit counts (launch order B2), read-only. `days` asks
 * for that many UTC days ending today (default and most below); top referrers are the most-linking
 * sites over the whole span.
 */
export const SITE_VISITS_REPORT = {
  daysParam: 'days',
  defaultDays: 30,
  maxDays: 90,
  topReferrers: 10,
} as const;

/** The `days` query parameter's own check (anything else is a 400). */
export const SiteVisitsDaysSchema = z.coerce.number().int().min(1).max(SITE_VISITS_REPORT.maxDays);

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const countSchema = z.number().int().nonnegative();

/** One UTC day: the views of each counted page that had any, most viewed first. */
export const SiteVisitsDaySchema = z.object({
  day: daySchema,
  paths: z.array(z.object({ path: z.enum(COUNTED_PATHS), views: countSchema })),
});
export type SiteVisitsDay = z.infer<typeof SiteVisitsDaySchema>;

/**
 * The report: every day in the span, oldest first (none skipped), the top linking sites, the
 * views that came from a shared link over the span, for every source tag (SHARE_REFS order, zero
 * included; launch order B3), and the beta list forms sent over the span from each page
 * (FORM_SOURCES order, zero included; launch order S9).
 */
export const SiteVisitsReportSchema = z.object({
  from: daySchema,
  to: daySchema,
  days: z.array(SiteVisitsDaySchema),
  referrers: z.array(
    z.object({ host: z.string().min(1).max(PAGE_VIEW_LIMITS.hostMax), views: countSchema }),
  ),
  shareLinks: z.array(z.object({ share: z.enum(SHARE_REFS), views: countSchema })),
  formSources: z.array(z.object({ source: z.enum(FORM_SOURCES), sends: countSchema })),
});
export type SiteVisitsReport = z.infer<typeof SiteVisitsReportSchema>;

/**
 * Complimentary club plans (product order item 9): the pilot clubs get the club plan free until a
 * day an operator picks, with no Stripe charge and no card. Stored as the club's plan (club-data
 * compPlans.ts: club_standard, source comp, paid through that day's end), so the signed
 * entitlement and the lapse rules are a paid plan's. A grant ends within `maxDays` of today.
 */
export const COMP_PLAN = { maxDays: 730 } as const;

/** A calendar day, YYYY-MM-DD (a grant's last day, in UTC). */
export const calendarDaySchema = z.iso.date();

/** The instant a grant's last day ends (UTC): its paidThrough, which Billing shows as that day. */
export const compPaidThrough = (day: string) => `${day}T23:59:59.999Z`;

/** The UTC calendar day `at` (ms) falls on. */
const utcDay = (at: number) => new Date(at).toISOString().slice(0, 10);

/**
 * The last days a grant may have now (UTC, YYYY-MM-DD): from today to the last day that ends
 * within `maxDays`, exactly what compPlanRefusal lets through. The grant form's date picker.
 */
export const compPlanDays = (now: number) => ({
  min: utcDay(now),
  max: utcDay(now + (COMP_PLAN.maxDays - 1) * DAY_MS),
});

/** POST /operator/comp-plans: give a club the club plan free through `until` (or move its end). */
export const CompPlanGrantSchema = z.strictObject({
  clubId: idSchema,
  until: calendarDaySchema,
});
export type CompPlanGrant = z.input<typeof CompPlanGrantSchema>;

/** A club on a complimentary plan that has not ended, as the Operator area lists it. */
export const CompPlanSchema = z.object({
  clubId: idSchema,
  /** The club's name, or null where the club is gone. */
  clubName: z.string().nullable(),
  /** The end of its last day (compPaidThrough). */
  paidThrough: timestampSchema,
});
export type CompPlan = z.infer<typeof CompPlanSchema>;

/** GET /operator/comp-plans: every club on one, the soonest to end first. */
export const CompPlanListSchema = z.object({ plans: z.array(CompPlanSchema) });
export type CompPlanList = z.infer<typeof CompPlanListSchema>;

/** Why a grant is refused (the club API's error code and words), or undefined when it may go. */
export function compPlanRefusal(
  current: Pick<Subscription, 'status' | 'source'> | null | undefined,
  paidThrough: string,
  now: number,
): { code: 'invalid' | 'conflict'; message: string } | undefined {
  const end = Date.parse(paidThrough);
  if (end <= now) return { code: 'invalid', message: 'the last day must be today or later' };
  if (end > now + COMP_PLAN.maxDays * DAY_MS) {
    return { code: 'invalid', message: `the last day must be within ${COMP_PLAN.maxDays} days` };
  }
  // A paying (or trialing) Stripe subscription is never replaced: it bills on its own.
  if (current && !isCompPlan(current) && isEntitledStatus(current.status)) {
    return { code: 'conflict', message: 'this club already has a Stripe subscription' };
  }
  return undefined;
}

/**
 * The club's plan once granted: club_standard, active, paid through the last day's end, with no
 * Stripe ids, interval or lifecycle fields (it bills nothing). `createdAt` stays the plan's first.
 */
export const compSubscription = (
  clubId: string,
  paidThrough: string,
  createdAt: string,
  now: string,
): Subscription => ({
  clubId,
  planId: CLUB_STANDARD_PLAN_ID,
  status: 'active',
  paidThrough,
  source: 'comp',
  createdAt,
  updatedAt: now,
});
