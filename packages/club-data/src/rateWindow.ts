/**
 * A fixed-window rate limit: one counter item per caller and window, which DynamoDB TTL deletes
 * when the window ends. Taking a slot is one conditional UpdateItem (an ADD while under the limit),
 * so concurrent containers share the count without reading it first. The site's page views
 * (siteAnalytics.ts) and the club API's address search (repository/clubs.ts) use it.
 */
import { ConditionFailed, type Ctx, update } from './db';
import { epochSeconds, type Key } from './items';
import { TTL_ATTRIBUTE } from './table';

/** At most `max` in each fixed window of `windowMs`. */
export interface RateLimit {
  readonly max: number;
  readonly windowMs: number;
}

/** Where a caller's count is kept: its item for the window starting then, and the attribute. */
export interface RateCounter {
  readonly keyFor: (windowStartIso: string) => Key;
  readonly attribute: string;
}

/** Counts one in the current window: `limited` (and nothing counted) once it holds `max`. */
export async function takeWindowSlot(
  ctx: Ctx,
  limit: RateLimit,
  counter: RateCounter,
): Promise<'ok' | 'limited'> {
  const at = ctx.now().getTime();
  const start = at - (at % limit.windowMs);
  try {
    await update(
      ctx,
      counter.keyFor(new Date(start).toISOString()),
      'ADD #n :one SET #exp = :exp',
      {
        condition: 'attribute_not_exists(#n) OR #n < :max',
        names: { '#n': counter.attribute, '#exp': TTL_ATTRIBUTE },
        values: {
          ':one': 1,
          ':max': limit.max,
          ':exp': epochSeconds(new Date(start + limit.windowMs)),
        },
      },
    );
    return 'ok';
  } catch (error) {
    if (error instanceof ConditionFailed) return 'limited';
    throw error;
  }
}
