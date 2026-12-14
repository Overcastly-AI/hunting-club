/**
 * Checkout: the club's mark of its last Stripe Checkout (one open at a time) and the
 * checkout_started event. Admins only.
 */
import { type BillingInterval, checkoutOpenSince, timestampSchema } from '@huntclub/shared';
import { z } from 'zod';
import type { Actor } from '../actor';
import { ConditionFailed, type Ctx, EXISTS, get, update } from '../db';
import { ClubDataError } from '../errors';
import { keys } from '../items';
import { actingUser, emitEvent } from '../productEvents';
import { authorizeClub, fromItem, notFound } from './common';

/** The club item's mark of its last Checkout's start (claimCheckout). */
const ClubCheckoutSchema = z.object({ checkoutStartedAt: timestampSchema.optional() });

/** Admins: when the club's last Checkout started (claimCheckout), if one ever did. */
export async function checkoutStartedAt(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
): Promise<string | undefined> {
  await authorizeClub(ctx, actor, clubId, 'manageBilling');
  const item = await get(ctx, keys.club(clubId));
  if (!item) throw notFound();
  return fromItem(ClubCheckoutSchema, item).checkoutStartedAt;
}

/**
 * Admins, as Checkout starts: marks the club's Checkout started now, unless another is still open
 * (isCheckoutOpen: started within CHECKOUT_OPEN_MINUTES), refused with `checkout_open`. One
 * conditional write, so two Checkouts at once (two tabs, a double click) can't both pass and
 * charge the club twice before Stripe's webhook lands. Returns the mark (releaseCheckout's key).
 */
export async function claimCheckout(ctx: Ctx, actor: Actor, clubId: string): Promise<string> {
  await authorizeClub(ctx, actor, clubId, 'manageBilling');
  const now = ctx.nowIso();
  try {
    await update(ctx, keys.club(clubId), 'SET #at = :now', {
      names: { '#at': 'checkoutStartedAt' },
      values: { ':now': now, ':since': checkoutOpenSince(now) },
      condition: `${EXISTS} AND (attribute_not_exists(#at) OR #at <= :since)`,
    });
  } catch (e) {
    if (!(e instanceof ConditionFailed)) throw e;
    if (!(await get(ctx, keys.club(clubId)))) throw notFound();
    throw new ClubDataError('checkout_open', 'a Checkout for this club is still open');
  }
  return now;
}

/**
 * Admins: a Checkout claimed at `startedAt` that Stripe never made (it failed): the club may
 * start another at once. Only that claim is taken back, never a newer one.
 */
export async function releaseCheckout(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  startedAt: string,
): Promise<void> {
  await authorizeClub(ctx, actor, clubId, 'manageBilling');
  try {
    await update(ctx, keys.club(clubId), 'REMOVE #at', {
      names: { '#at': 'checkoutStartedAt' },
      values: { ':at': startedAt },
      condition: '#at = :at',
    });
  } catch (e) {
    // A newer claim (or none): nothing of this one is left to take back.
    if (!(e instanceof ConditionFailed)) throw e;
  }
}

/** A Stripe Checkout the club API just made (checkout_started). */
export interface CheckoutStarted {
  /** Stripe's Checkout Session id: one event per session. */
  sessionId: string;
  /** Where it was started from, as checkoutSource keeps it. */
  source: string;
  interval: BillingInterval;
  /** The session's livemode (false in test mode). */
  livemode: boolean;
}

/**
 * Admins, once Stripe made their Checkout (product order item 3): checkout_started, with its
 * source, interval and livemode. Recording never fails the Checkout.
 */
export async function recordCheckoutStarted(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  input: CheckoutStarted,
): Promise<void> {
  await authorizeClub(ctx, actor, clubId, 'manageBilling');
  await emitEvent(ctx, {
    event: 'checkout_started',
    userId: actingUser(actor),
    clubId,
    at: ctx.nowIso(),
    scope: input.sessionId,
    livemode: input.livemode,
    extras: { source: input.source, interval: input.interval },
  });
}
