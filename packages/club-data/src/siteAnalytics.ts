/**
 * The public site's visit counts (launch order B2) in the shared club table: per UTC day, a
 * counter per page, per linking site and per shared link's source tag (launch order B3; only
 * SHARE_REFS) (SITE_ANALYTICS_PREFIXES), each item deleted by DynamoDB
 * TTL SITE_ANALYTICS_RETENTION_DAYS after its day. A view is a number added to a counter, never
 * an item of its own: no IP, no user agent and no time of day is ever stored with it.
 *
 * The rate limit counts a caller's views per fixed hourly window on an item keyed by its IP's
 * rate-limit key (rateKey.ts, as the site forms do), which expires when the window ends.
 *
 * UpdateItem only (an ADD, conditional for the rate limit): the site-forms Lambda's IAM allows
 * nothing else on these partitions. The operator's report reads them in repository/operator.ts.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import {
  type PageViewRecord,
  PAGE_VIEW_RATE_LIMIT,
  SITE_ANALYTICS_RETENTION_MS,
} from '@huntclub/shared/siteAnalytics';
import {
  type ClubDataOptions,
  ConditionFailed,
  createCtx,
  type Ctx,
  DOCUMENT_CLIENT_OPTIONS,
  update,
} from './db';
import { epochSeconds, type Key, keys } from './items';
import { createRateKeyer } from './rateKey';
import { TTL_ATTRIBUTE } from './table';

/** The attribute holding a counter's number. */
export const PAGE_VIEW_COUNT = 'views';

export interface PageViewStore {
  /**
   * Counts one view from this caller in the current rate window: `limited` (and nothing counted)
   * once the caller has PAGE_VIEW_RATE_LIMIT.max views in it.
   */
  takeRateSlot(caller: string): Promise<'ok' | 'limited'>;
  /**
   * Adds one to the day's counter for the page, for the linking site when there is one, and for
   * the shared link's source tag when there is one.
   */
  countPageView(record: PageViewRecord): Promise<void>;
}

/** When a day's counts are deleted: the end of the day plus the retention. */
const dayExpiry = (day: string) =>
  epochSeconds(new Date(Date.parse(`${day}T00:00:00.000Z`) + SITE_ANALYTICS_RETENTION_MS));

/** ADD one to a counter, and set when it expires (the same for every view of the day). */
const addOne = (ctx: Ctx, key: Key, expiresAt: number) =>
  ctx.doc.send(
    new UpdateCommand({
      TableName: ctx.table,
      Key: key,
      UpdateExpression: 'ADD #n :one SET #exp = :exp',
      ExpressionAttributeNames: { '#n': PAGE_VIEW_COUNT, '#exp': TTL_ATTRIBUTE },
      ExpressionAttributeValues: { ':one': 1, ':exp': expiresAt },
    }),
  );

export function createPageViewStore(
  options: Pick<ClubDataOptions, 'client' | 'tableName' | 'now' | 'newRateSalt'>,
): PageViewStore {
  const ctx = createCtx(options);
  const rateKey = createRateKeyer(ctx, options.newRateSalt);
  return {
    async takeRateSlot(caller) {
      const { max, windowMs } = PAGE_VIEW_RATE_LIMIT;
      const at = ctx.now().getTime();
      const start = at - (at % windowMs);
      try {
        await update(
          ctx,
          keys.pageViewRate(await rateKey(caller), new Date(start).toISOString()),
          'ADD #n :one SET #exp = :exp',
          {
            condition: 'attribute_not_exists(#n) OR #n < :max',
            names: { '#n': PAGE_VIEW_COUNT, '#exp': TTL_ATTRIBUTE },
            values: { ':one': 1, ':max': max, ':exp': epochSeconds(new Date(start + windowMs)) },
          },
        );
        return 'ok';
      } catch (error) {
        if (error instanceof ConditionFailed) return 'limited';
        throw error;
      }
    },

    async countPageView(record) {
      const expiresAt = dayExpiry(record.day);
      await addOne(ctx, keys.pageViewPath(record.day, record.path), expiresAt);
      if (record.ref !== undefined) {
        await addOne(ctx, keys.pageViewRef(record.day, record.ref), expiresAt);
      }
      if (record.share !== undefined) {
        await addOne(ctx, keys.pageViewShare(record.day, record.share), expiresAt);
      }
    },
  };
}

/** Production: the store on the real table, with the default AWS credentials. */
export function pageViewStoreForTable(tableName: string): PageViewStore {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), DOCUMENT_CLIENT_OPTIONS);
  return createPageViewStore({ client, tableName });
}
