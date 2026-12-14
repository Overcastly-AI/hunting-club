// The in-memory club service's club itself: its settings, radio key, plan and billing.
import { CheckoutRequestSchema, ClubSecretPutRequestSchema } from '../api';
import { entitlementFor } from '../entitlement';
import { ClubApiRequestError } from '../apiClient';
import { isCheckoutOpen } from '../checkoutOpen';
import { ClubUpdateSchema } from '../club';
import type { Polygon } from '../fields';
import { planKeepsClub } from '../clubLeaving';
import { zoneOnlyWaitsFor } from '../locationPrivacy';
import { clubWithProperties, propertiesRenamedWithClub } from '../properties';
import {
  type AnsweredCalls,
  type ClubContext,
  clubOrThrow,
  myMembership,
  requireAdmin,
  stamp,
} from './context';
import { patched, randomBytes } from './data';
import { savedProperty } from './places';

/** The club as the club service sends it: its acreage and line from its properties. */
export const clubView = (context: ClubContext) =>
  clubWithProperties(clubOrThrow(context), context.data.properties);

/** An app from before properties sends its one line with the club: it saves to the first property. */
function saveClubLine(context: ClubContext, clubId: string, boundary: Polygon) {
  const { data } = context;
  const [first] = data.properties;
  if (!first) {
    savedProperty(context, clubId, { name: clubOrThrow(context).name, boundary });
    return;
  }
  data.properties = data.properties.map((p) => (p === first ? { ...p, boundary } : p));
}

export function clubCalls(
  context: ClubContext,
): AnsweredCalls<'getClub' | 'updateClub' | 'deleteClub'> {
  const { data } = context;
  return {
    getClub: () => clubView(context),
    updateClub(clubId, patch) {
      requireAdmin(context);
      const { boundary, ...fields } = ClubUpdateSchema.parse(patch);
      const club = clubOrThrow(context);
      if (fields.locationPolicy === 'zone' && data.zoneOnlyWaits)
        throw new ClubApiRequestError('conflict', 409, zoneOnlyWaitsFor(data.zoneOnlyWaits));
      if (boundary) saveClubLine(context, clubId, boundary);
      const now = stamp();
      data.club = patched(club, { ...fields, updatedAt: now });
      // As the club service does: the properties still named after the club follow a rename.
      if (fields.name !== undefined) {
        const renames = propertiesRenamedWithClub(data.properties, club.name, fields.name);
        data.properties = data.properties.map((p) => {
          const renamed = renames.find((r) => r.id === p.id);
          return renamed ? { ...p, name: renamed.name, updatedAt: now } : p;
        });
      }
      return clubView(context);
    },
    // Delete club: its admins only, never while its plan bills (planKeepsClub).
    deleteClub() {
      clubOrThrow(context);
      if (myMembership(context)?.role !== 'admin') throw new ClubApiRequestError('forbidden', 403);
      if (planKeepsClub(data.subscription)) throw new ClubApiRequestError('plan_active', 409);
      Object.assign(data, { club: null, members: [], invites: [], stands: [], zones: [] });
    },
  };
}

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** The club's radio key, made up on first use when the data gives none. */
function channelKeyOf({ data }: ClubContext): string {
  data.channelKey ??= base64(randomBytes(32));
  return data.channelKey;
}

export function secretCalls(context: ClubContext): AnsweredCalls<'getClubSecret' | 'resetClubKey'> {
  const { data } = context;
  return {
    getClubSecret(clubId) {
      requireAdmin(context);
      const { createdAt, updatedAt } = clubOrThrow(context);
      const channelKey = channelKeyOf(context);
      return { clubId, channelKey, keyVersion: data.keyVersion ?? 1, createdAt, updatedAt };
    },
    /** Reset club key: the new key from the admin's phone, checked as the club API does. */
    resetClubKey(clubId, request) {
      requireAdmin(context);
      data.channelKey = ClubSecretPutRequestSchema.parse(request).channelKey;
      data.keyVersion = (data.keyVersion ?? 1) + 1;
      return {
        clubId,
        channelKey: data.channelKey,
        keyVersion: data.keyVersion,
        createdAt: clubOrThrow(context).createdAt,
        updatedAt: stamp(),
      };
    },
  };
}

export function billingCalls(
  context: ClubContext,
): AnsweredCalls<'getEntitlement' | 'getSubscription' | 'openBillingPortal' | 'startCheckout'> {
  const { data } = context;
  return {
    getEntitlement: (clubId) =>
      context.signEntitlement(entitlementFor(clubId, data.subscription ?? undefined), new Date()),
    getSubscription: () => ({
      subscription: data.subscription ?? null,
      trialAvailable: data.trialAvailable ?? true,
      // As the route: the last Checkout's start, while it is open.
      ...(isCheckoutOpen(data.checkoutStartedAt, Date.now())
        ? { checkoutStartedAt: data.checkoutStartedAt }
        : {}),
    }),
    openBillingPortal() {
      if (data.paymentsConfigured === false) throw new ClubApiRequestError('not_configured', 503);
      // As the route: a plan with no Stripe customer (complimentary) has no portal.
      const customer = data.subscription?.stripeCustomerId;
      if (!customer) throw new ClubApiRequestError('not_found', 404);
      return { url: `https://billing.stripe.com/p/session/${customer}` };
    },
    startCheckout(clubId, request) {
      const { planId, interval } = CheckoutRequestSchema.parse(request);
      if (data.paymentsConfigured === false) throw new ClubApiRequestError('not_configured', 503);
      // As the club API: one open Checkout per club (claimCheckout).
      if (isCheckoutOpen(data.checkoutStartedAt, Date.now()))
        throw new ClubApiRequestError('checkout_open', 409);
      data.checkoutStartedAt = stamp();
      const sameClub = clubOrThrow(context).id === clubId;
      return { url: `https://checkout.stripe.com/c/pay/cs_test_${planId}_${interval}_${sameClub}` };
    },
  };
}
