/**
 * What the metrics job reads (repository/metrics.ts): the product events of a span of days (one
 * Query per `EVENTS#<day>` partition), the club facts folded from them (`METRICS#CLUBS`, one
 * Query), and the beta list's sign-ups (one Query of its GSI1 partition). Never a Scan.
 *
 * The club facts keep, per club, the earliest of what the definitions need history for (made,
 * first property line, stand and invite join, first active day, trial, payment, pilot plan) and
 * whether it is internal or test, so a run reads only the last weeks' events. Folding keeps the
 * earliest of each, so folding a day twice changes nothing.
 */
import { DAY_MS, dayEndMs, idSchema, timestampSchema } from '@huntclub/shared';
import { PRODUCT_EVENT_RETENTION_MS, type ProductEventName } from '@huntclub/shared/productEvents';
import { pool } from '@huntclub/shared/promised';
import { utcDay, utcDaySpan } from '@huntclub/shared/siteAnalytics';
import { z } from 'zod';
import { type Ctx, queryAll, replace } from '../db';
import { ATTR, epochSeconds, GSI1, gsi1Keys, keys } from '../items';
import { PRODUCT_EVENT_PREFIXES, TTL_ATTRIBUTE } from '../table';
import { fromItem } from './common';

/** Day partitions read at once (each one Query). */
export const READ_CONCURRENCY = 16;
/** Events older than this are gone (TTL): nothing to read. */
export const RETENTION_DAYS = PRODUCT_EVENT_RETENTION_MS / DAY_MS;

/** What the job reads of an event: when, which, whose club and account, and its flags. */
const EventRowSchema = z.object({
  ts: timestampSchema,
  event: z.string(),
  clubId: idSchema.optional(),
  userHash: z.string().optional(),
  internal: z.boolean(),
  livemode: z.boolean().optional(),
});
export type EventRow = z.infer<typeof EventRowSchema> & { event: ProductEventName };

/** One club's facts, folded from its events (the earliest of each kept). */
const ClubFactsSchema = z.object({
  clubId: idSchema,
  createdAt: timestampSchema.optional(),
  propertyAt: timestampSchema.optional(),
  standAt: timestampSchema.optional(),
  /** Its first member who joined through an invite. */
  inviteJoinAt: timestampSchema.optional(),
  firstActiveDay: z.iso.date().optional(),
  trialAt: timestampSchema.optional(),
  /** Its first payment (subscription_activated). */
  paidAt: timestampSchema.optional(),
  /** Its first pilot plan (comp_granted). */
  compAt: timestampSchema.optional(),
  /** Made by an internal account, or marked internal by its service events (listed). */
  internal: z.boolean(),
  /** Any of its events was Stripe test mode. */
  test: z.boolean(),
  lastSeen: timestampSchema,
});
export type ClubFacts = z.infer<typeof ClubFactsSchema>;

/** The fact each event sets (its first). */
const FIRST_OF: Partial<Record<ProductEventName, keyof ClubFacts>> = {
  club_created: 'createdAt',
  property_saved: 'propertyAt',
  stand_created: 'standAt',
  member_joined: 'inviteJoinAt',
  trial_started: 'trialAt',
  subscription_activated: 'paidAt',
  comp_granted: 'compAt',
};

export const ms = (iso: string) => Date.parse(iso);
const earliest = <T extends string>(a: T | undefined, b: T) =>
  a === undefined || ms(b) < ms(a) ? b : a;
export const latest = (a: string, b: string) => (ms(b) > ms(a) ? b : a);

/**
 * Whether an account's event counts for its club: not an internal account's (an operator helping
 * a live club), unless the club itself is test mode (then every event of it is marked internal).
 */
export const countsForUser = (e: EventRow) => !e.internal || e.livemode === false;

/** The club facts with one more event folded in. */
function folded(before: ClubFacts | undefined, e: EventRow & { clubId: string }): ClubFacts {
  const next: ClubFacts = before
    ? { ...before }
    : { clubId: e.clubId, internal: false, test: false, lastSeen: e.ts };
  next.lastSeen = latest(next.lastSeen, e.ts);
  if (e.livemode === false) next.test = true;
  const clubWide = e.userHash === undefined || e.event === 'club_created';
  if (clubWide) next.internal ||= e.internal;
  if (!clubWide && !countsForUser(e)) return next;
  const field = FIRST_OF[e.event];
  if (field) (next as Record<string, unknown>)[field] = earliest(next[field] as string, e.ts);
  if (e.event === 'club_active_day') {
    next.firstActiveDay = earliest(next.firstActiveDay, utcDay(new Date(e.ts)));
  }
  return next;
}

/** Folds the events into the facts; answers the clubs whose facts changed. */
export function foldEvents(facts: Map<string, ClubFacts>, rows: readonly EventRow[]): Set<string> {
  const changed = new Set<string>();
  for (const e of rows) {
    if (e.clubId === undefined) continue;
    const before = facts.get(e.clubId);
    const next = folded(before, { ...e, clubId: e.clubId });
    facts.set(e.clubId, next);
    if (JSON.stringify(before) !== JSON.stringify(next)) changed.add(e.clubId);
  }
  return changed;
}

/** The `count` days ending on `day`, oldest first. */
export const daysEnding = (day: string, count: number) =>
  utcDaySpan(new Date(dayEndMs(day) - DAY_MS), Math.max(count, 0));

/** Every event of the days, each day one Query (its whole partition). */
export async function readEvents(ctx: Ctx, days: readonly string[]): Promise<EventRow[]> {
  const perDay = await pool(days, READ_CONCURRENCY, (day) =>
    queryAll(ctx, {
      KeyConditionExpression: '#pk = :pk',
      ExpressionAttributeNames: { '#pk': ATTR.PK },
      ExpressionAttributeValues: { ':pk': `${PRODUCT_EVENT_PREFIXES.day}${day}` },
    }),
  );
  return perDay.flat().flatMap((item) => {
    const row = EventRowSchema.safeParse(item);
    return row.success ? [row.data as EventRow] : [];
  });
}

/** Every club's facts (one Query of their partition). */
export async function readFacts(ctx: Ctx): Promise<Map<string, ClubFacts>> {
  const items = await queryAll(ctx, {
    KeyConditionExpression: '#pk = :pk',
    ExpressionAttributeNames: { '#pk': ATTR.PK },
    ExpressionAttributeValues: { ':pk': keys.metricsClubs() },
  });
  return new Map(
    items.map((item) => {
      const facts = fromItem(ClubFactsSchema, item);
      return [facts.clubId, facts];
    }),
  );
}

/** Writes a club's facts, kept until the events' retention after its last event. */
export const writeFacts = (ctx: Ctx, f: ClubFacts) =>
  replace(ctx, {
    ...keys.metricsClub(f.clubId),
    ...f,
    [TTL_ATTRIBUTE]: epochSeconds(new Date(ms(f.lastSeen) + PRODUCT_EVENT_RETENTION_MS)),
  });

export interface WaitlistSignup {
  email: string;
  at: string;
}

/** The beta list's sign-ups made from `from`'s start to `to`'s end (one Query of GSI1). */
export async function readWaitlist(ctx: Ctx, from: string, to: string): Promise<WaitlistSignup[]> {
  const items = await queryAll(ctx, {
    IndexName: GSI1,
    KeyConditionExpression: '#pk = :pk AND #sk BETWEEN :from AND :to',
    ExpressionAttributeNames: { '#pk': ATTR.GPK, '#sk': ATTR.GSK },
    ExpressionAttributeValues: {
      ':pk': gsi1Keys.siteFormsPartition('waitlist'),
      ':from': `${from}T00:00:00.000Z`,
      ':to': new Date(dayEndMs(to)).toISOString(),
    },
  });
  return items.flatMap((item) =>
    typeof item.email === 'string' && typeof item.createdAt === 'string'
      ? [{ email: item.email, at: item.createdAt }]
      : [],
  );
}
