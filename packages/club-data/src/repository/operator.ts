/**
 * The operator's read-only views (authz.ts authorizeOperator): whether the caller is an operator,
 * and the site's contact messages, newest first, a page at a time (a Query on GSI1, never a Scan).
 * Nothing here writes, and message bodies never reach a log or an error.
 */
import {
  base64UrlDecode,
  base64UrlEncode,
  type ContactMessagePage,
  ContactMessageRecordSchema,
  OPERATOR_PAGING,
  OperatorCursorSchema,
  type OperatorStatus,
} from '@huntclub/shared';
import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { z } from 'zod';
import type { Actor } from '../actor';
import { authorizeOperator, isOperator, requireUser } from '../authz';
import type { Ctx } from '../db';
import { ClubDataError } from '../errors';
import { ATTR, GSI1, gsi1Keys, keys } from '../items';
import { SITE_FORM_PREFIXES } from '../table';
import { fromItem, validate } from './common';

/** Whether the signed-in caller is an operator (the web shows its Operator area). */
export async function getOperatorStatus(ctx: Ctx, actor: Actor): Promise<OperatorStatus> {
  return { operator: await isOperator({ sub: requireUser(actor) }, ctx.operators) };
}

const CONTACT_PARTITION = gsi1Keys.siteFormsPartition('contact');
const CONTACT_SORT_KEY = keys.contactMessage('').SK!;

/** Where a page stopped (DynamoDB's LastEvaluatedKey on GSI1): a contact message's keys only. */
const ContactCursorSchema = z.strictObject({
  [ATTR.PK]: z.string().startsWith(SITE_FORM_PREFIXES.contact),
  [ATTR.SK]: z.literal(CONTACT_SORT_KEY),
  [ATTR.GPK]: z.literal(CONTACT_PARTITION),
  [ATTR.GSK]: z.string().min(1),
});

const encodeCursor = (key: Record<string, unknown>) =>
  base64UrlEncode(new TextEncoder().encode(JSON.stringify(key)));

/** The cursor back to a start key; anything else (edited, or another partition's) is invalid. */
function decodeCursor(cursor: string): Record<string, string> {
  validate(OperatorCursorSchema, cursor);
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(base64UrlDecode(cursor)));
  } catch {
    throw new ClubDataError('invalid', 'cursor is not one this API gave');
  }
  const key = ContactCursorSchema.safeParse(parsed);
  if (!key.success) throw new ClubDataError('invalid', 'cursor is not one this API gave');
  return key.data;
}

/** Operators: the site's contact messages, newest first; `cursor` is a page's `next`. */
export async function listContactMessages(
  ctx: Ctx,
  actor: Actor,
  cursor?: string,
): Promise<ContactMessagePage> {
  await authorizeOperator(actor, ctx.operators);
  const start = cursor === undefined ? undefined : decodeCursor(cursor);
  const out = await ctx.doc.send(
    new QueryCommand({
      TableName: ctx.table,
      IndexName: GSI1,
      KeyConditionExpression: '#pk = :pk',
      ExpressionAttributeNames: { '#pk': ATTR.GPK },
      ExpressionAttributeValues: { ':pk': CONTACT_PARTITION },
      ScanIndexForward: false,
      Limit: OPERATOR_PAGING.pageSize,
      ExclusiveStartKey: start,
    }),
  );
  const messages = (out.Items ?? []).map((item) =>
    fromItem(ContactMessageRecordSchema, {
      ...item,
      id: String(item[ATTR.PK]).slice(SITE_FORM_PREFIXES.contact.length),
    }),
  );
  return {
    messages,
    ...(out.LastEvaluatedKey ? { next: encodeCursor(out.LastEvaluatedKey) } : {}),
  };
}
