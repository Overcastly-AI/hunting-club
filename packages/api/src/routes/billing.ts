import { ANONYMOUS, ClubDataError, type ClubData } from '@huntclub/club-data';
import {
  API_PATHS,
  CheckoutRequestSchema,
  type Entitlement,
  isCheckoutOpen,
  isEntitledStatus,
  type SubscriptionResponse,
} from '@huntclub/shared';
import type { z } from 'zod';
import { createBillingPortal, createCheckout } from '../billing';
import type { ClubApiDeps } from '../clubApi';
import { errorFields, log } from '../log';
import type { Route } from '../router';
import { type Ctx, route } from './context';

/** The entitlement with its signed token, or as it is when it cannot be signed (logged). */
async function signedEntitlement(
  deps: ClubApiDeps,
  entitlement: Entitlement,
): Promise<Entitlement> {
  if (!entitlement.featuresUntil || !deps.entitlementSigner) return entitlement;
  try {
    return (await deps.entitlementSigner())(entitlement, deps.now?.() ?? new Date());
  } catch (error) {
    log.error('entitlement_unsigned', errorFields(error));
    return entitlement;
  }
}

/** The club's last Checkout's start while it is still open (isCheckoutOpen), else none. */
async function openCheckout(data: ClubData, c: Ctx, clubId: string) {
  const startedAt = await data.checkoutStartedAt(c.actor, clubId);
  const now = (c.deps.now?.() ?? new Date()).getTime();
  return isCheckoutOpen(startedAt, now) ? { checkoutStartedAt: startedAt } : {};
}

/**
 * Starts a Stripe Checkout for the club's plan; returns its URL. Refused while another for the
 * club is open (claimCheckout, `checkout_open`): Stripe's webhook has not confirmed it yet, and a
 * second could charge the club twice.
 */
async function startCheckout(
  data: ClubData,
  c: Ctx,
  clubId: string,
  { planId, interval, source }: z.output<typeof CheckoutRequestSchema>,
): Promise<{ url: string }> {
  const club = await data.getBillableClub(c.actor, clubId);
  // One live subscription per club: plan changes go through the portal instead.
  const current = await data.getSubscription(c.actor, club.id);
  if (current && isEntitledStatus(current.status)) {
    throw new ClubDataError('conflict', 'this club already has a subscription');
  }
  const plan = (await data.listPlans(ANONYMOUS)).find((pl) => pl.id === planId);
  if (!plan) throw new ClubDataError('invalid', 'unknown plan');
  const priceId = c.deps.checkout.prices[planId]?.[interval];
  if (!priceId) {
    throw new ClubDataError('not_configured', 'no Stripe price for this plan and interval');
  }
  const startedAt = await data.claimCheckout(c.actor, club.id);
  let session;
  try {
    const stripe = await c.deps.stripe();
    // Taken as this Checkout starts (not when Stripe reports it), so none gets past it.
    const trial = await data.claimTrial(c.actor, club.id);
    session = await createCheckout(stripe, {
      clubId: club.id,
      planId,
      priceId,
      config: c.deps.checkout,
      trial,
      interval,
      source,
      // A club subscribing again stays one Stripe customer (one portal, one history).
      ...(current?.stripeCustomerId ? { customerId: current.stripeCustomerId } : {}),
    });
  } catch (error) {
    // Stripe made no Checkout: nothing can be paid twice, so the admin may try again at once.
    await data.releaseCheckout(c.actor, club.id, startedAt);
    throw error;
  }
  await data.recordCheckoutStarted(c.actor, club.id, {
    sessionId: session.id,
    source,
    interval,
    livemode: session.livemode,
  });
  return { url: session.url };
}

/** Billing: the club's entitlement and subscription, Checkout and the Stripe portal. */
export function billingRoutes(data: ClubData): Route<Ctx>[] {
  return [
    route({
      method: 'GET',
      path: API_PATHS.entitlement,
      handle: async (c, p) =>
        signedEntitlement(c.deps, await data.getEntitlement(c.actor, p.clubId)),
    }),
    route({
      method: 'GET',
      path: API_PATHS.subscription,
      handle: async (c, p): Promise<SubscriptionResponse> => ({
        subscription: await data.getSubscription(c.actor, p.clubId),
        trialAvailable: await data.trialAvailable(c.actor, p.clubId),
        ...(await openCheckout(data, c, p.clubId)),
      }),
    }),
    route({
      method: 'POST',
      path: API_PATHS.checkout,
      body: CheckoutRequestSchema,
      handle: (c, p, request) => startCheckout(data, c, p.clubId, request),
    }),
    route({
      method: 'POST',
      path: API_PATHS.billingPortal,
      handle: async (c, p) => {
        const club = await data.getBillableClub(c.actor, p.clubId);
        // Like Checkout: no Stripe prices means Stripe is not set up in this environment.
        if (Object.keys(c.deps.checkout.prices).length === 0) {
          throw new ClubDataError('not_configured', 'payments are not set up yet');
        }
        const subscription = await data.getSubscription(c.actor, club.id);
        // A complimentary plan with no earlier Stripe plan has no Stripe customer: no portal.
        const customerId = subscription?.stripeCustomerId;
        if (!customerId) throw new ClubDataError('not_found', 'no Stripe subscription yet');
        const url = await createBillingPortal(await c.deps.stripe(), {
          customerId,
          returnUrl: c.deps.checkout.portalReturnUrl,
        });
        return { url };
      },
    }),
  ];
}
