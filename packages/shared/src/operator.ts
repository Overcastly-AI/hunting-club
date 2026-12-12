// The operator (the product owner) and what only they see: wire types of the club API's
// /operator routes, one source for the API (packages/api), its client and the web admin's
// Operator area. Who is an operator is decided by club-data's authz (isOperator), never here.
import { z } from 'zod';
import { timestampSchema } from './fields';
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
