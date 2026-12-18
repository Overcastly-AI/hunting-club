// Product events (product order items 1 to 5): one structured record per account and club
// lifecycle action and one per club active day, kept server-side and first-party in the shared
// club table beside the site's visit counts (launch order B2), deleted by TTL after the same
// retention. One source for the event names, each event's allow-list of fields (its strict schema)
// and the internal-account aliases; club-data productEvents.ts writes them, nothing else does.
//
// An event never holds an email, a name, a position, a key or a token: the club's id and a keyed
// hash of the account's id (userHash, HMAC-SHA256 under a key the owner keeps in SSM) only. The
// billing events Stripe reports (SERVICE_EVENT_SCHEMAS) have no account at all: the club only.
// The app never sends any of this: free users never call our backend.
import { z } from 'zod';
import { CHECKOUT_SOURCE_PATTERN } from './checkoutSource';
import { billingIntervalSchema, STRIPE_CANCEL_REASONS } from './club/club';
import { InviteRoleSchema } from './enumSchemas';
import { idSchema, timestampSchema } from './fields';
import { SITE_ANALYTICS_RETENTION_DAYS, SITE_ANALYTICS_RETENTION_MS } from './site/siteAnalytics';

/**
 * How long an event is kept: the site's visit-count retention (one analytics retention). The
 * Privacy Policy says the days.
 */
export const PRODUCT_EVENT_RETENTION_DAYS = SITE_ANALYTICS_RETENTION_DAYS;
export const PRODUCT_EVENT_RETENTION_MS = SITE_ANALYTICS_RETENTION_MS;

/** A userHash: HMAC-SHA256 of the account's Cognito sub, lower-case hex. */
export const USER_HASH_PATTERN = /^[0-9a-f]{64}$/;

/** Fields on every event, an account's or the service's. */
const SERVICE_COMMON = {
  ts: timestampSchema,
  /** An internal or test account or club (left out of metrics): isInternal... in club-data. */
  internal: z.boolean(),
  /**
   * Stripe's livemode, false in test mode: of the club's subscription where it has one, or of the
   * event's own Checkout Session or subscription.
   */
  livemode: z.boolean().optional(),
};

/** Fields on every account's event: the common ones and who acted. */
const COMMON = { ...SERVICE_COMMON, userHash: z.string().regex(USER_HASH_PATTERN) };

/** A club's event: the common fields, its club, its name and its own allow-listed extras. */
const clubEvent = <const E extends string, S extends z.ZodRawShape>(event: E, extras: S) =>
  z.strictObject({ ...COMMON, clubId: idSchema, event: z.literal(event), ...extras });

/** An event the service records about a club (no account acted, so no userHash). */
const serviceEvent = <const E extends string, S extends z.ZodRawShape>(event: E, extras: S) =>
  z.strictObject({ ...SERVICE_COMMON, clubId: idSchema, event: z.literal(event), ...extras });

/**
 * A billing event the Stripe webhook records, with the subscription's interval and its own
 * allow-listed extras.
 */
const billingEvent = <const E extends string, S extends z.ZodRawShape>(event: E, extras: S) =>
  serviceEvent(event, { interval: billingIntervalSchema.optional(), ...extras });

/**
 * The service's events (product order items 4 and 9): the Stripe webhook's, from the club's
 * subscription, and the comp-plans Lambda's. Each is one action (its Stripe subscription or
 * invoice, or the grant's end), whichever Stripe event or sweep reports it.
 */
export const SERVICE_EVENT_SCHEMAS = {
  /** The subscription began with the free trial. */
  trial_started: billingEvent('trial_started', {}),
  /** The subscription's first successful payment (once per subscription). */
  subscription_activated: billingEvent('subscription_activated', {}),
  /** A later period paid for. */
  subscription_renewed: billingEvent('subscription_renewed', {}),
  /** One failed try at an invoice (Stripe's attempt_count). */
  payment_failed: billingEvent('payment_failed', { attempt: z.number().int().min(0) }),
  /** The subscription ended (Stripe status canceled), with Stripe's reason if it gave one. */
  subscription_canceled: billingEvent('subscription_canceled', {
    reason: z.enum(STRIPE_CANCEL_REASONS).optional(),
  }),
  /**
   * An operator gave the club a complimentary plan, or moved its end (product order item 9):
   * `until`, its paidThrough. A pilot club: counted as an active club, never as paid, a trial or
   * revenue (no interval, no Stripe events). Recorded by the comp-plans Lambda, no account.
   */
  comp_granted: serviceEvent('comp_granted', { until: timestampSchema }),
  /** The complimentary plan's last day passed (the comp-plans sweep): `until`, as granted. */
  comp_ended: serviceEvent('comp_ended', { until: timestampSchema }),
};
export type ServiceEventName = keyof typeof SERVICE_EVENT_SCHEMAS;
export const SERVICE_EVENT_NAMES = Object.keys(SERVICE_EVENT_SCHEMAS) as ServiceEventName[];

/**
 * Every event and its allow-list: a strict schema refuses any other field, so an email, a name or
 * a position can never be stored with one.
 */
export const PRODUCT_EVENT_SCHEMAS = {
  ...SERVICE_EVENT_SCHEMAS,
  /** The account's first authenticated club API request (dated when Cognito made the account). */
  account_created: z.strictObject({ ...COMMON, event: z.literal('account_created') }),
  club_created: clubEvent('club_created', {}),
  /** The club's first property line only. */
  property_saved: clubEvent('property_saved', {}),
  /** The club's first stand only. */
  stand_created: clubEvent('stand_created', {}),
  invite_created: clubEvent('invite_created', { role: InviteRoleSchema }),
  member_joined: clubEvent('member_joined', { via: z.literal('invite'), role: InviteRoleSchema }),
  /** An admin took someone off the roster, or a member left (self). */
  member_removed: clubEvent('member_removed', { by: z.enum(['admin', 'self']) }),
  map_pack_built: clubEvent('map_pack_built', { sizeBytes: z.number().int().min(0) }),
  /** At most once per account, club and UTC day: any authenticated request about the club. */
  club_active_day: clubEvent('club_active_day', {}),
  /**
   * An admin started a Stripe Checkout (product order item 3): where from (the admin link's
   * `src`, checkoutSource.ts), the interval chosen, and the session's livemode.
   */
  checkout_started: clubEvent('checkout_started', {
    source: z.string().regex(CHECKOUT_SOURCE_PATTERN),
    interval: billingIntervalSchema,
  }),
};

export type ProductEventName = keyof typeof PRODUCT_EVENT_SCHEMAS;
export const PRODUCT_EVENT_NAMES = Object.keys(PRODUCT_EVENT_SCHEMAS) as ProductEventName[];
export type ProductEvent<E extends ProductEventName = ProductEventName> = z.infer<
  (typeof PRODUCT_EVENT_SCHEMAS)[E]
>;

/** The fields every event carries (`clubId` on every club event, no userHash on the service's). */
export const PRODUCT_EVENT_COMMON_FIELDS = [...Object.keys(COMMON), 'event', 'clubId'] as const;
type CommonField = (typeof PRODUCT_EVENT_COMMON_FIELDS)[number];

/** What an emitter adds to the common fields: the event's own allow-listed extras. */
export type ProductEventExtras<E extends ProductEventName> = Omit<ProductEvent<E>, CommonField>;

/** Every field an event may carry: its allow-list. */
export const productEventFields = (event: ProductEventName): string[] =>
  Object.keys(PRODUCT_EVENT_SCHEMAS[event].shape);

/**
 * The plus-address tags of the team's test accounts (`name+uitest@…`, `name+huntclubuat@…`). They
 * name no person; the owner's own addresses and subs stay out of the repo, in the internal-accounts
 * SSM parameter.
 */
export const INTERNAL_EMAIL_TAGS = ['uitest', 'huntclubuat'] as const;

/**
 * True for an internal account's email: listed (any case), or a plus address whose tag starts
 * with one of INTERNAL_EMAIL_TAGS (`+uitest`, `+uitest2`).
 */
export function isInternalEmail(email: string, listed: ReadonlySet<string>): boolean {
  const address = email.trim().toLowerCase();
  if ([...listed].some((entry) => entry.toLowerCase() === address)) return true;
  const tags = address.replace(/@.*$/, '').split('+').slice(1);
  return tags.some((tag) => INTERNAL_EMAIL_TAGS.some((internal) => tag.startsWith(internal)));
}
