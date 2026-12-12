/**
 * Stripe webhook (Lambda Function URL, thin events). Order of work:
 * 1. Verify the signature over the exact raw body; reject before any other work.
 * 2. Ignore event types we don't handle (200, so Stripe stops sending them).
 * 3. Re-fetch the subscription from Stripe (event order isn't guaranteed) and apply
 *    its current state (plan from its price; an unconfigured price is skipped) with club-data's applyStripeEvent, idempotent on the event id.
 *    A club with two subscriptions follows one; events for the other are recorded but
 *    never downgrade the club (outcome `other_subscription`).
 * A Stripe or database failure answers 500 so Stripe retries (for up to 3 days).
 * A permanent data problem (e.g. the subscription belongs to another club) is logged
 * and acknowledged, because retrying can't fix it. Never logs bodies or secrets.
 */
import { type ClubData, ClubDataError, SERVICE } from '@huntclub/club-data';
import type { StripePrices } from '@huntclub/shared';
import { subscriptionIdForEvent, subscriptionState, type StripeApi } from './billing';
import { errorResponse } from './errors';
import { type Handler, headerOf, jsonResponse, methodOf, rawBody } from './http';
import { errorFields, log as logger } from './log';

/** A verified thin event (what Stripe's parseEventNotification returns). */
export interface ThinEvent {
  id: string;
  type: string;
  /** Singleton objects (no id) are never ones we act on. */
  related_object?: { id?: string; type: string } | null;
}

export interface StripeWebhookDeps {
  data: ClubData;
  /** Verifies the `stripe-signature` header over the raw body; throws if invalid. */
  verify: (payload: Buffer, signature: string) => ThinEvent;
  stripe: StripeApi;
  /** Price id per plan and interval: the plan a subscription is on comes from its price. */
  prices: StripePrices;
}

export function createStripeWebhook(deps: StripeWebhookDeps): Handler {
  return async (event) => {
    if (methodOf(event) !== 'POST') return { ...errorResponse('not_found'), statusCode: 405 };
    let thin: ThinEvent;
    try {
      thin = deps.verify(rawBody(event), headerOf(event, 'stripe-signature') ?? '');
    } catch {
      logger.info('stripe-webhook', { outcome: 'bad_signature' });
      return errorResponse('invalid', 'invalid signature');
    }
    const log = (outcome: string, extra: Record<string, unknown> = {}) =>
      logger.info('stripe-webhook', { eventId: thin.id, type: thin.type, outcome, ...extra });

    try {
      const subscriptionId = await subscriptionIdForEvent(deps.stripe, thin);
      if (!subscriptionId) {
        log('ignored');
        return jsonResponse(200, { received: true, outcome: 'ignored' });
      }
      const sub = await deps.stripe.retrieveSubscription(subscriptionId);
      const state = subscriptionState(sub, deps.prices);
      // Retrying can't fix either: acknowledged, and the club keeps its previous state.
      if (state === 'not_ours') {
        log(state);
        return jsonResponse(200, { received: true, outcome: 'ignored' });
      }
      if (state === 'unknown_price') {
        log('ignored', { reason: state });
        return jsonResponse(200, { received: true, outcome: 'ignored', reason: state });
      }
      const outcome = await deps.data.applyStripeEvent(SERVICE, { eventId: thin.id, ...state });
      log(outcome, { status: state.status });
      return jsonResponse(200, { received: true, outcome });
    } catch (error) {
      if (error instanceof ClubDataError) {
        log('rejected', { code: error.code });
        return jsonResponse(200, { received: true, outcome: 'rejected', code: error.code });
      }
      log('retry', errorFields(error));
      return errorResponse('internal');
    }
  };
}
