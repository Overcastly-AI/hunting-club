/**
 * Single-table item layout: how every entity is keyed. The README's access-pattern
 * table documents the same layout; change both together.
 */
import type { MetricsPeriod } from '@huntclub/shared';
import type { FormSource, SiteFormKind } from '@huntclub/shared/siteForms';
import type { ShareRef } from '@huntclub/shared/shareLinks';
import {
  CLUB_API_RATE_PREFIXES,
  CLUB_PARTITION_PREFIX,
  GSIS,
  METRICS_PREFIX,
  PARTITION_PREFIXES,
  PRODUCT_EVENT_PREFIXES,
  RATE_SALT_PREFIXES,
  SITE_ANALYTICS_PREFIXES,
  SITE_FORM_PREFIXES,
  TABLE_KEYS,
  TTL_ATTRIBUTE,
} from './table';

export type Key = Record<string, string>;

const PK = TABLE_KEYS.partitionKey;
const SK = TABLE_KEYS.sortKey;
const GPK = GSIS.gsi1.partitionKey;
const GSK = GSIS.gsi1.sortKey;
/** The one secondary index (overloaded). */
export const GSI1 = GSIS.gsi1.indexName;

const key = (pk: string, sk: string): Key => ({ [PK]: pk, [SK]: sk });
const gsi1 = (pk: string, sk: string): Key => ({ [GPK]: pk, [GSK]: sk });

const clubPk = (clubId: string) => `${CLUB_PARTITION_PREFIX}${clubId}`;

/** Sort-key prefixes of the item collections inside a club partition. */
export const CLUB_COLLECTIONS = {
  member: 'MEMBER#',
  property: 'PROPERTY#',
  /** Zones keep the sort-key prefix they had as areas (no data rewritten for a rename). */
  zone: 'AREA#',
  stand: 'STAND#',
  harvest: 'HARVEST#',
  mapPack: 'MAPPACK#',
} as const;
export type ClubCollection = keyof typeof CLUB_COLLECTIONS;

/** Mesh-id counters: one per club and kind of place. */
export type PlaceKind = 'property' | 'zone' | 'stand';

/**
 * Each kind's name in its mesh-id counter and claim keys. Zones keep the one they had as areas,
 * so their counted ids and claims carry on (zones keep their mesh ids).
 */
const MESH_ID_KEY_NAMES: Record<PlaceKind, string> = {
  property: 'PROPERTY',
  zone: 'AREA',
  stand: 'STAND',
};

export const keys = {
  clubPartition: (clubId: string) => ({ [PK]: clubPk(clubId) }),
  club: (clubId: string) => key(clubPk(clubId), 'CLUB'),
  secret: (clubId: string) => key(clubPk(clubId), 'SECRET'),
  /** One map-pack build at a time per club: held (with a TTL) while a build runs. */
  mapPackBuild: (clubId: string) => key(clubPk(clubId), 'MAPPACK_BUILD'),
  /** One map-pack build at a time account-wide (caps cost and USGS load). */
  mapPackBuildGlobal: key('MAPPACK_BUILD', 'GLOBAL'),
  // Billing items live in their own partitions (PARTITION_PREFIXES) so the Stripe
  // webhook's IAM policy can be limited to them with dynamodb:LeadingKeys.
  subscription: (clubId: string) =>
    key(`${PARTITION_PREFIXES.subscription}${clubId}`, 'SUBSCRIPTION'),
  meshCounter: (clubId: string, kind: PlaceKind) =>
    key(clubPk(clubId), `MESHID#${MESH_ID_KEY_NAMES[kind]}`),
  /**
   * Uniqueness guard: a derived mesh id (one a phone proposed for a place it made offline) is
   * claimed by one place of the club and kind, for good (kept after a delete: never reused).
   */
  meshIdClaim: (clubId: string, kind: PlaceKind, meshId: number) =>
    key(clubPk(clubId), `MESHCLAIM#${MESH_ID_KEY_NAMES[kind]}#${meshId}`),
  /**
   * An admin took this user off the club's roster (removedAt): invites made before then no longer
   * let them back in (redeemInvite). Kept until the club is deleted; a later removal moves it on.
   */
  removal: (clubId: string, userId: string) => key(clubPk(clubId), `REMOVED#${userId}`),
  /**
   * What one account has done across clubs: how many clubs it created (CLUBS_PER_USER_MAX) and the
   * club whose Checkout took its one free trial.
   */
  user: (userId: string) => key(`USER#${userId}`, 'USER'),
  inClub: (clubId: string, collection: ClubCollection, id: string) =>
    key(clubPk(clubId), `${CLUB_COLLECTIONS[collection]}${id}`),
  invite: (token: string) => key(`INVITE#${token}`, 'INVITE'),
  plan: (planId: string) => key(`PLAN#${planId}`, 'PLAN'),
  stripeEvent: (eventId: string) =>
    key(`${PARTITION_PREFIXES.stripeEvent}${eventId}`, 'STRIPE_EVENT'),
  /**
   * Uniqueness guard: a Stripe subscription belongs to exactly one club. In the
   * subscription prefix (Stripe ids start with `sub_`, club ids are UUIDs, so the
   * two never collide) so the webhook may write it.
   */
  stripeSubscription: (subscriptionId: string) =>
    key(`${PARTITION_PREFIXES.subscription}${subscriptionId}`, 'STRIPE_SUBSCRIPTION'),
  /**
   * When an open complimentary plan ends (compPlans.ts): one item per club on one, sorted by its
   * end in one partition, so the hourly sweep finds the ended ones and the Operator area lists
   * them, each with one Query (never a Scan). In the subscription prefix, so only the billing
   * writers write it; club ids are UUIDs and Stripe ids start with `sub_`, so it never collides.
   */
  compPlanEnd: (paidThrough: string, clubId: string) =>
    key(COMP_PLANS_PARTITION, `${COMP_PLAN_END}${paidThrough}#${clubId}`),
  // The public site's forms (SITE_FORM_PREFIXES): outside every club, in partitions of their own.
  /** One beta list entry per address: the hash of the normalized address, so a repeat collapses. */
  waitlistSignup: (emailHash: string) =>
    key(`${SITE_FORM_PREFIXES.waitlist}${emailHash}`, 'WAITLIST'),
  contactMessage: (messageId: string) =>
    key(`${SITE_FORM_PREFIXES.contact}${messageId}`, 'CONTACT'),
  /** One send from a caller (its IP keyed by rateKey.ts), counted for the rate limit; expires (TTL). */
  formSend: (addressHash: string, atIso: string, sendId: string) =>
    key(`${SITE_FORM_PREFIXES.send}${addressHash}`, `SEND#${atIso}#${sendId}`),
  formSendsPartition: (addressHash: string) => `${SITE_FORM_PREFIXES.send}${addressHash}`,
  // The site's visit counts (SITE_ANALYTICS_PREFIXES): a partition per UTC day, no club.
  /** A day's views of one page (a counter). */
  pageViewPath: (day: string, path: string) =>
    key(siteAnalyticsDay(day), `${PAGE_VIEW_SORT.path}${path}`),
  /** A day's views linked from one site (a counter, by its host). */
  pageViewRef: (day: string, host: string) =>
    key(siteAnalyticsDay(day), `${PAGE_VIEW_SORT.ref}${host}`),
  /** A day's opens of shared links with one source tag (a counter, by its allow-listed tag). */
  pageViewShare: (day: string, share: ShareRef) =>
    key(siteAnalyticsDay(day), `${PAGE_VIEW_SORT.share}${share}`),
  /** A day's beta list forms sent from one page (a counter, by its FormSource). */
  formSendSource: (day: string, source: FormSource) =>
    key(siteAnalyticsDay(day), `${PAGE_VIEW_SORT.form}${source}`),
  siteAnalyticsDay: (day: string) => siteAnalyticsDay(day),
  /** The rate-limit salt of one UTC day (rateKey.ts); expires (TTL). */
  rateSalt: (day: string) => key(`${RATE_SALT_PREFIXES.salt}${day}`, 'SALT'),
  /** A caller's page views in one rate window (its IP keyed by rateKey.ts); expires (TTL). */
  pageViewRate: (addressHash: string, windowStartIso: string) =>
    key(`${SITE_ANALYTICS_PREFIXES.rate}${addressHash}`, `WINDOW#${windowStartIso}`),
  /** An account's address searches in one rate window (its user id's keyHash); expires (TTL). */
  addressSearchRate: (userKey: string, windowStartIso: string) =>
    key(`${CLUB_API_RATE_PREFIXES.addressSearch}${userKey}`, `WINDOW#${windowStartIso}`),
  // The product events (PRODUCT_EVENT_PREFIXES): outside every club, in partitions of their own.
  /** One event: its day's partition, its name, what makes it one action, and whose it is. */
  productEvent: (day: string, event: string, scope: string, userHash: string) =>
    key(`${PRODUCT_EVENT_PREFIXES.day}${day}`, `${event}#${scope}#${userHash}`),
  /** An account whose first request was counted (account_created), and whether it is internal. */
  eventAccount: (userHash: string) => key(eventUserPartition(userHash), 'ACCOUNT'),
  /** The club's first event of this kind was counted (property_saved, stand_created). */
  eventOnce: (clubId: string, event: string) =>
    key(`${PRODUCT_EVENT_PREFIXES.once}${clubId}`, event),
  // The metrics (METRICS_PREFIX): outside every club, in partitions of their own.
  /** One snapshot: its period's partition, sorted by its first day. */
  metricsSnapshot: (period: MetricsPeriod, from: string) => key(metricsPartition(period), from),
  metricsSnapshots: (period: MetricsPeriod) => metricsPartition(period),
  /** One club's facts, folded from its events. */
  metricsClub: (clubId: string) => key(METRICS_CLUBS_PARTITION, clubId),
  metricsClubs: () => METRICS_CLUBS_PARTITION,
  /** The last day the job folded into the club facts. */
  metricsCursor: key(`${METRICS_PREFIX}STATE`, 'CURSOR'),
};

const metricsPartition = (period: MetricsPeriod) => `${METRICS_PREFIX}${period.toUpperCase()}`;
const METRICS_CLUBS_PARTITION = `${METRICS_PREFIX}CLUBS`;

/** The complimentary plans' end items' partition and their sort keys' prefix (keys.compPlanEnd). */
export const COMP_PLANS_PARTITION = `${PARTITION_PREFIXES.subscription}COMP_PLANS`;
export const COMP_PLAN_END = 'END#';

/**
 * Sort-key prefixes inside a day's visit counts: a page's counter, a linking site's, a share tag's,
 * and the beta list forms sent from a page.
 */
export const PAGE_VIEW_SORT = {
  path: 'PATH#',
  ref: 'REF#',
  share: 'SHARE#',
  form: 'FORM#',
} as const;
function siteAnalyticsDay(day: string) {
  return `${SITE_ANALYTICS_PREFIXES.day}${day}`;
}

/** GSI1 entries (overloaded index). */
export const gsi1Keys = {
  /** A user's memberships across clubs ("my clubs"). */
  memberOfUser: (userId: string, clubId: string) => gsi1(`USER#${userId}`, clubPk(clubId)),
  userPartition: (userId: string) => `USER#${userId}`,
  /** A club's invites (admin list, revoke by id). */
  clubInvite: (clubId: string, inviteId: string) =>
    gsi1(clubInvitesPartition(clubId), `INVITE#${inviteId}`),
  clubInvitesPartition: (clubId: string) => clubInvitesPartition(clubId),
  plan: (planId: string) => gsi1(PLANS_PARTITION, `PLAN#${planId}`),
  /**
   * The site's beta list and contact messages, newest last, for a read-only admin list (a Query on
   * the index; never a Scan of the table).
   */
  siteFormEntry: (kind: SiteFormKind, createdAt: string, id: string) =>
    gsi1(siteFormsPartition(kind), `${createdAt}#${id}`),
  siteFormsPartition: (kind: SiteFormKind) => siteFormsPartition(kind),
  plansPartition: () => PLANS_PARTITION,
  /** Every product-event item of one account (its events and its marker), for its deletion. */
  eventUser: (userHash: string, sortKey: string) => gsi1(eventUserPartition(userHash), sortKey),
  eventUserPartition: (userHash: string) => eventUserPartition(userHash),
};
function eventUserPartition(userHash: string) {
  return `${PRODUCT_EVENT_PREFIXES.user}${userHash}`;
}
const PLANS_PARTITION = 'PLANS';
function siteFormsPartition(kind: SiteFormKind) {
  return `SITE_FORMS#${kind.toUpperCase()}`;
}
function clubInvitesPartition(clubId: string) {
  return `${clubPk(clubId)}#INVITES`;
}

export const ATTR = { PK, SK, GPK, GSK } as const;

/**
 * Expiry (guest passes, invites): entities carry `expiresAt` as an ISO timestamp; items
 * store it only in the TTL attribute, as epoch seconds (what DynamoDB TTL deletes on).
 * Conditions compare that attribute with `epochSeconds(now)`.
 */
export const epochSeconds = (isoOrDate: string | Date) =>
  Math.ceil(new Date(isoOrDate).getTime() / 1000);

/** Entity → item attributes: drops `expiresAt`, adds the TTL attribute when set. */
export function withExpiry<T extends { expiresAt?: string | undefined }>(entity: T) {
  const { expiresAt, ...rest } = entity;
  return { ...rest, ...(expiresAt ? { [TTL_ATTRIBUTE]: epochSeconds(expiresAt) } : {}) };
}

/** Item → entity attributes: the TTL attribute back to an ISO `expiresAt`. */
export function readExpiry(item: Record<string, unknown>): Record<string, unknown> {
  const ttl = item[TTL_ATTRIBUTE];
  if (typeof ttl !== 'number') return item;
  const { [TTL_ATTRIBUTE]: _ttl, ...rest } = item;
  return { ...rest, expiresAt: new Date(ttl * 1000).toISOString() };
}

/** Condition fragment: the item has no expiry or it is still in the future. */
export const notExpired = (now: Date) => ({
  condition: '(attribute_not_exists(#exp) OR #exp > :nowSec)',
  names: { '#exp': TTL_ATTRIBUTE },
  values: { ':nowSec': Math.floor(now.getTime() / 1000) },
});
