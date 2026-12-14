// The Api stack's IAM tables (api-stack.ts, api-workers.ts): which item actions each Lambda may
// take, and on which partition keys (dynamodb:LeadingKeys).
import {
  CLUB_PARTITION_PREFIX,
  gsi1Keys,
  METRICS_PREFIX,
  PARTITION_PREFIXES,
  PRODUCT_EVENT_PREFIXES,
  RATE_SALT_PREFIXES,
  SITE_ANALYTICS_PREFIXES,
  SITE_FORM_PREFIXES,
} from '@huntclub/club-data';

/** Item actions the map-pack builder needs to settle a pack and release the club's lock. */
export const MAP_PACK_BUILDER_TABLE_ACTIONS = [
  'dynamodb:GetItem',
  'dynamodb:UpdateItem',
  'dynamodb:DeleteItem',
];

/**
 * Data actions the club API needs (no Scan, no streams, no table management): club-data's
 * db.ts helpers (Get, Query, Put, Update, Delete, TransactWriteItems, whose items IAM checks
 * as Put/Update/Delete/ConditionCheck). No Batch*: no club API path uses them (deleteClub's
 * BatchWriteItem is service-only and no Lambda calls it).
 */
export const CLUB_API_TABLE_ACTIONS = [
  'dynamodb:GetItem',
  'dynamodb:Query',
  'dynamodb:PutItem',
  'dynamodb:UpdateItem',
  'dynamodb:DeleteItem',
  'dynamodb:ConditionCheckItem',
];

/** Partition keys of the billing items (subscriptions, processed Stripe events). */
export const BILLING_LEADING_KEYS = Object.values(PARTITION_PREFIXES).map((p) => `${p}*`);

/**
 * What the club API may do in the user pool: delete an account's sign-in (DELETE /me), and read
 * an account's email and creation date for its product events (account_created, internal).
 */
export const CLUB_API_USER_POOL_ACTIONS = [
  'cognito-idp:AdminDeleteUser',
  'cognito-idp:AdminGetUser',
];

/**
 * Writes the club API may never make to billing partitions: only the Stripe webhook writes
 * them (club-data applyStripeEvent). The club API still reads them (GetItem) and checks them
 * in transactions (ConditionCheckItem: claimTrial, stillOpen).
 */
export const CLUB_API_DENIED_BILLING_ACTIONS = [
  'dynamodb:PutItem',
  'dynamodb:UpdateItem',
  'dynamodb:DeleteItem',
  'dynamodb:BatchWriteItem',
];

/** Item actions the Stripe webhook needs to record events and upsert subscriptions. */
export const STRIPE_WEBHOOK_TABLE_ACTIONS = [
  'dynamodb:GetItem',
  'dynamodb:PutItem',
  'dynamodb:UpdateItem',
  'dynamodb:ConditionCheckItem',
];

/**
 * Item actions the comp-plans Lambda needs in billing partitions (club-data compPlans.ts): read
 * and write a club's billing item and its grant's end item (puts and deletes, in transactions),
 * and Query the end items' one partition (the sweep, never a Scan). No UpdateItem, no Batch.
 */
export const COMP_PLANS_TABLE_ACTIONS = [
  'dynamodb:GetItem',
  'dynamodb:Query',
  'dynamodb:PutItem',
  'dynamodb:DeleteItem',
  'dynamodb:ConditionCheckItem',
];

/** The comp-plans Lambda reads only the club item in a club's partition (its name; it exists). */
export const COMP_PLANS_CLUB_ACTIONS = ['dynamodb:GetItem'];
export const CLUB_LEADING_KEYS = [`${CLUB_PARTITION_PREFIX}*`];

/**
 * Item actions the site forms need (club-data siteForms.ts): PutItem for a sign-up, a message and
 * a counted send, Query to count a caller's sends. No GetItem, no Update or Delete, no Scan.
 */
export const SITE_FORMS_TABLE_ACTIONS = ['dynamodb:PutItem', 'dynamodb:Query'];

/** Partition keys of the site forms' items: the only ones the site-forms Lambda may touch. */
export const SITE_FORM_LEADING_KEYS = Object.values(SITE_FORM_PREFIXES).map((p) => `${p}*`);

/**
 * Item actions the site's visit counts need (club-data siteAnalytics.ts): UpdateItem only, an ADD
 * to a day's counter and to a caller's rate-window count. No Put, Get, Query, Delete or Scan.
 */
export const SITE_ANALYTICS_TABLE_ACTIONS = ['dynamodb:UpdateItem'];

/**
 * Item actions on the daily rate-limit salt (club-data rateKey.ts): GetItem to read the day's,
 * PutItem to make it if it is not there yet (conditional). No Query, Update, Delete or Scan.
 */
export const RATE_SALT_TABLE_ACTIONS = ['dynamodb:GetItem', 'dynamodb:PutItem'];

/** Partition keys of the rate-limit salts: only the site-forms Lambda reads or makes them. */
export const RATE_SALT_LEADING_KEYS = Object.values(RATE_SALT_PREFIXES).map((p) => `${p}*`);

/**
 * The product events the map-pack builder (map_pack_built) and the Stripe webhook (the billing
 * events) record, club-data productEvents.ts: a conditional PutItem, only in the events' day
 * partitions.
 */
export const PRODUCT_EVENT_DAY_ACTIONS = ['dynamodb:PutItem'];
export const PRODUCT_EVENT_DAY_LEADING_KEYS = [`${PRODUCT_EVENT_PREFIXES.day}*`];

/**
 * The metrics Lambda (product order item 6, club-data repository/metrics.ts): Query the product
 * events' day partitions; read a club's billing item (GetItem only, never a write); Query the
 * beta list's sign-ups on GSI1 (their one index partition); and read and write only its own
 * METRICS# partitions (snapshots, club facts, cursor). No Scan, Update, Delete or Batch anywhere.
 */
export const METRICS_EVENT_ACTIONS = ['dynamodb:Query'];
export const METRICS_BILLING_ACTIONS = ['dynamodb:GetItem'];
export const METRICS_WAITLIST_ACTIONS = ['dynamodb:Query'];
export const METRICS_WAITLIST_LEADING_KEYS = [gsi1Keys.siteFormsPartition('waitlist')];
export const METRICS_TABLE_ACTIONS = ['dynamodb:GetItem', 'dynamodb:Query', 'dynamodb:PutItem'];
export const METRICS_LEADING_KEYS = [`${METRICS_PREFIX}*`];

/** Partition keys of the visit counts: the site-forms Lambda adds to them, nothing else. */
export const SITE_ANALYTICS_LEADING_KEYS = Object.values(SITE_ANALYTICS_PREFIXES).map(
  (p) => `${p}*`,
);
