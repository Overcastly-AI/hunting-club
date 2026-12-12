/**
 * The key a public Lambda's rate limit stores for a caller: HMAC-SHA256 of its IP address under a
 * random 32-byte salt of the current UTC day, never the IP and never a plain hash of it (an IPv4
 * address has only about 4 billion values, so a plain SHA-256 is reversed by trying them all).
 *
 * The day's salt is an item in the shared table (`RATE_SALT#<day>`), made on first use by a
 * conditional put and read back, so every Lambda container keys the same IP the same way that
 * day; each container then keeps it until the day ends. DynamoDB TTL deletes it RATE_SALT_TTL_MS
 * after the day starts, and with it any way to link a stored key back to an IP.
 *
 * Used by the site forms' and the page views' rate windows. The salt and the IP are never logged.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { DAY_MS } from '@huntclub/shared';
import { utcDay } from '@huntclub/shared/siteAnalytics';
import { ConditionFailed, type Ctx, get, NOT_EXISTS, put } from './db';
import { epochSeconds, keys } from './items';
import { TTL_ATTRIBUTE } from './table';

/** Bytes of a day's salt. */
export const RATE_SALT_BYTES = 32;
/** How long a day's salt is kept, from the start of its day: its day and the next, no longer. */
export const RATE_SALT_TTL_MS = 2 * DAY_MS;
/** The attribute holding a day's salt (base64). */
export const RATE_SALT_ATTRIBUTE = 'salt';

/** A caller's rate-limit key for today (lower-case hex). */
export type RateKeyer = (caller: string) => Promise<string>;

/** The day's salt as stored: made now if it is not there yet, else whoever made it first. */
async function daySalt(ctx: Ctx, day: string, newSalt: () => Uint8Array): Promise<Buffer> {
  const key = keys.rateSalt(day);
  const read = async () => {
    const item = await get(ctx, key);
    const salt = item?.[RATE_SALT_ATTRIBUTE];
    return typeof salt === 'string' ? Buffer.from(salt, 'base64') : undefined;
  };
  const stored = await read();
  if (stored) return stored;
  const expiresAt = new Date(Date.parse(`${day}T00:00:00.000Z`) + RATE_SALT_TTL_MS);
  try {
    await put(
      ctx,
      {
        ...key,
        [RATE_SALT_ATTRIBUTE]: Buffer.from(newSalt()).toString('base64'),
        [TTL_ATTRIBUTE]: epochSeconds(expiresAt),
      },
      { condition: NOT_EXISTS },
    );
  } catch (error) {
    // Another container made it first: use theirs.
    if (!(error instanceof ConditionFailed)) throw error;
  }
  const made = await read();
  if (!made) throw new Error('rate salt missing after it was made');
  return made;
}

/**
 * The rate-limit keyer on a store's table and clock. It keeps the day's salt (one read, at most one
 * write, a day per container) and keys each caller with it.
 */
export function createRateKeyer(
  ctx: Ctx,
  newSalt: () => Uint8Array = () => randomBytes(RATE_SALT_BYTES),
): RateKeyer {
  let cached: { day: string; salt: Promise<Buffer> } | undefined;
  return async (caller) => {
    const day = utcDay(ctx.now());
    let current = cached;
    if (current?.day !== day) {
      const salt = daySalt(ctx, day, newSalt);
      current = { day, salt };
      cached = current;
      // A failed read is not kept: the next caller tries again.
      salt.catch(() => {
        if (cached?.salt === salt) cached = undefined;
      });
    }
    return createHmac('sha256', await current.salt)
      .update(caller)
      .digest('hex');
  };
}
