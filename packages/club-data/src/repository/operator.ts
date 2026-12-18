/**
 * The operator's read-only views (authz.ts authorizeOperator): whether the caller is an operator,
 * the site's contact messages, newest first, a page at a time (a Query on GSI1, never a Scan), and
 * the site's visit counts (one Query per day's partition, never a Scan).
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
  SITE_VISITS_REPORT,
  SiteVisitsDaysSchema,
  type SiteVisitsReport,
} from '@huntclub/shared';
import { isShareRef, SHARE_REFS, type ShareRef } from '@huntclub/shared/shareLinks';
import { COUNTED_PATHS, type CountedPath, utcDaySpan } from '@huntclub/shared/siteAnalytics';
import { FORM_SOURCES, type FormSource } from '@huntclub/shared/siteForms';
import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { z } from 'zod';
import type { Actor } from '../actor';
import { authorizeOperator, isOperator, requireUser } from '../authz';
import { type Ctx, queryAll } from '../db';
import { ClubDataError } from '../errors';
import { ATTR, GSI1, gsi1Keys, keys, PAGE_VIEW_SORT } from '../items';
import { PAGE_VIEW_COUNT } from '../siteAnalytics';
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

const isCountedPath = (path: string): path is CountedPath =>
  (COUNTED_PATHS as readonly string[]).includes(path);

/** The span's tallies, folded from each day's counters. */
interface SpanTallies {
  referrers: Map<string, number>;
  shareLinks: Map<ShareRef, number>;
  formSources: Map<FormSource, number>;
}

const isFormSource = (source: string): source is FormSource =>
  (FORM_SOURCES as readonly string[]).includes(source);

/** Adds `count` to a key's tally. */
const addTo = <K>(tally: Map<K, number>, key: K, count: number) =>
  tally.set(key, (tally.get(key) ?? 0) + count);

/**
 * One day's counters: its page views (returned, most first), and its linking sites, share tags and
 * form pages added to the span's tallies. A tag or page no longer allow-listed is skipped.
 */
function foldDay(items: Record<string, unknown>[], tallies: SpanTallies) {
  const paths: SiteVisitsReport['days'][number]['paths'] = [];
  for (const item of items) {
    const sort = String(item[ATTR.SK]);
    const count = Number(item[PAGE_VIEW_COUNT] ?? 0);
    const after = (prefix: string) => (sort.startsWith(prefix) ? sort.slice(prefix.length) : '');
    const path = after(PAGE_VIEW_SORT.path);
    const host = after(PAGE_VIEW_SORT.ref);
    const share = after(PAGE_VIEW_SORT.share);
    const source = after(PAGE_VIEW_SORT.form);
    if (isCountedPath(path)) paths.push({ path, views: count });
    else if (host) addTo(tallies.referrers, host, count);
    else if (isShareRef(share)) addTo(tallies.shareLinks, share, count);
    else if (isFormSource(source)) addTo(tallies.formSources, source, count);
  }
  return paths.sort((a, b) => b.views - a.views || a.path.localeCompare(b.path));
}

/**
 * Operators: the site's visit counts for the last `days` UTC days (today included; the query
 * parameter as given, default SITE_VISITS_REPORT.defaultDays): each day's views per page, most
 * viewed first, the sites that linked here most over the span, the views from shared links by
 * source tag over the span (every tag, zero included), and the beta list forms sent from each page
 * over the span (every page, zero included). Days with no views are listed empty, so the
 * report has every day.
 */
export async function getSiteVisits(
  ctx: Ctx,
  actor: Actor,
  days?: string,
): Promise<SiteVisitsReport> {
  await authorizeOperator(actor, ctx.operators);
  const count = validate(SiteVisitsDaysSchema, days ?? SITE_VISITS_REPORT.defaultDays);
  const span = utcDaySpan(ctx.now(), count);
  const tallies: SpanTallies = {
    referrers: new Map(),
    shareLinks: new Map(SHARE_REFS.map((share) => [share, 0])),
    formSources: new Map(FORM_SOURCES.map((source) => [source, 0])),
  };
  const report = await Promise.all(
    span.map(async (day) => {
      const items = await queryAll(ctx, {
        KeyConditionExpression: '#pk = :pk',
        ExpressionAttributeNames: { '#pk': ATTR.PK },
        ExpressionAttributeValues: { ':pk': keys.siteAnalyticsDay(day) },
      });
      return { day, paths: foldDay(items, tallies) };
    }),
  );
  return {
    from: span[0]!,
    to: span[span.length - 1]!,
    days: report,
    referrers: [...tallies.referrers]
      .map(([host, views]) => ({ host, views }))
      .sort((a, b) => b.views - a.views || a.host.localeCompare(b.host))
      .slice(0, SITE_VISITS_REPORT.topReferrers),
    shareLinks: [...tallies.shareLinks].map(([share, views]) => ({ share, views })),
    formSources: [...tallies.formSources].map(([source, sends]) => ({ source, sends })),
  };
}
