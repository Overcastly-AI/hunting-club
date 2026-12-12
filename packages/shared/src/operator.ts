// The operator (the product owner) and what only they see: wire types of the club API's
// /operator routes, one source for the API (packages/api), its client and the web admin's
// Operator area. Who is an operator is decided by club-data's authz (isOperator), never here.
import { z } from 'zod';
import { timestampSchema } from './fields';
import { SHARE_REFS } from './shareLinks';
import { COUNTED_PATHS, PAGE_VIEW_LIMITS } from './siteAnalytics';
import { SITE_FORM_LIMITS } from './siteForms';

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
 * The report: every day in the span, oldest first (none skipped), the top linking sites, and the
 * views that came from a shared link over the span, for every source tag (SHARE_REFS order, zero
 * included; launch order B3).
 */
export const SiteVisitsReportSchema = z.object({
  from: daySchema,
  to: daySchema,
  days: z.array(SiteVisitsDaySchema),
  referrers: z.array(
    z.object({ host: z.string().min(1).max(PAGE_VIEW_LIMITS.hostMax), views: countSchema }),
  ),
  shareLinks: z.array(z.object({ share: z.enum(SHARE_REFS), views: countSchema })),
});
export type SiteVisitsReport = z.infer<typeof SiteVisitsReportSchema>;
