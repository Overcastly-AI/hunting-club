// The club API's billing, map, operator and join routes (apiClient.ts): each takes the client's
// `call`.
import { z } from 'zod';
import { API_PATHS } from './apiPaths';
import {
  type CheckoutRequest,
  CheckoutRequestSchema,
  CheckoutResponseSchema,
  BillingPortalResponseSchema,
  type ClubSecretPutRequest,
  ClubSecretPutRequestSchema,
  ClubSecretResponseSchema,
  EntitlementSchema,
  type MapPackRequest,
  MapPackRequestResponseSchema,
  MapPackRequestSchema,
  type RedeemInviteRequest,
  RedeemInviteRequestSchema,
  SubscriptionResponseSchema,
} from './api';
import { MapPackSchema, MemberSchema } from '../club/club';
import { GEOCODE, GeocodeResponseSchema } from '../map/geocode';
import {
  type CompPlanGrant,
  CompPlanGrantSchema,
  CompPlanListSchema,
  CompPlanSchema,
  ContactMessagePageSchema,
  OPERATOR_PAGING,
  OperatorStatusSchema,
  SITE_VISITS_REPORT,
  SiteVisitsReportSchema,
} from '../operator';

import { clubParams, type ApiCall } from './clubApiCall';

/** A club's entitlement, subscription and Stripe, and its radio key. */
export const billingRoutes = (call: ApiCall) => ({
  getEntitlement: (clubId: string) =>
    call('GET', API_PATHS.entitlement, clubParams(clubId), EntitlementSchema),
  getSubscription: (clubId: string) =>
    call('GET', API_PATHS.subscription, clubParams(clubId), SubscriptionResponseSchema),
  /** Stripe Checkout for the club's subscription; redirect the browser to `url`. */
  startCheckout: async (clubId: string, request: CheckoutRequest) =>
    call(
      'POST',
      API_PATHS.checkout,
      clubParams(clubId),
      CheckoutResponseSchema,
      CheckoutRequestSchema.parse(request),
    ),
  /** Stripe's customer portal for the club's subscription; redirect the browser to `url`. */
  openBillingPortal: (clubId: string) =>
    call('POST', API_PATHS.billingPortal, clubParams(clubId), BillingPortalResponseSchema),
  getClubSecret: (clubId: string) =>
    call('GET', API_PATHS.secret, clubParams(clubId), ClubSecretResponseSchema),
  /**
   * Admin: resets the club's radio key to a new one the admin's app or browser made
   * (`newClubChannelKey` in @huntclub/mesh); the key's version goes up. Old Club QR codes stop
   * working. Never log the request or the answer.
   */
  resetClubKey: async (clubId: string, request: ClubSecretPutRequest) =>
    call(
      'PUT',
      API_PATHS.secret,
      clubParams(clubId),
      ClubSecretResponseSchema,
      ClubSecretPutRequestSchema.parse(request),
    ),
});

/** A club's map packs, and street addresses on its map. */
export const mapRoutes = (call: ApiCall) => ({
  listMapPacks: (clubId: string) =>
    call('GET', API_PATHS.mapPacks, clubParams(clubId), z.array(MapPackSchema)),
  /** Admin: starts building a property's pack for one basemap; it is listed once built. */
  requestMapPack: async (clubId: string, request: MapPackRequest) =>
    call(
      'POST',
      API_PATHS.mapPacks,
      clubParams(clubId),
      MapPackRequestResponseSchema,
      MapPackRequestSchema.parse(request),
    ),
  /** Any member: a street address on the club's map, looked up by the Census (the web admin). */
  geocodeAddress: async (clubId: string, address: string) =>
    (
      await call('GET', API_PATHS.geocode, clubParams(clubId), GeocodeResponseSchema, undefined, {
        [GEOCODE.queryParam]: address,
      })
    ).results,
});

/** The Operator area (the product owner). */
export const operatorRoutes = (call: ApiCall) => ({
  /** Whether the signed-in account is an operator (the product owner): the Operator area. */
  getOperatorStatus: () => call('GET', API_PATHS.operatorMe, {}, OperatorStatusSchema),
  /** Operators only: the site's contact messages, newest first; `cursor` is a page's `next`. */
  listContactMessages: (cursor?: string) =>
    call(
      'GET',
      API_PATHS.operatorContactMessages,
      {},
      ContactMessagePageSchema,
      undefined,
      cursor === undefined ? undefined : { [OPERATOR_PAGING.cursorParam]: cursor },
    ),
  /** Operators only: the site's visit counts for the last `days` UTC days, and top referrers. */
  getSiteVisits: (days?: number) =>
    call(
      'GET',
      API_PATHS.operatorSiteVisits,
      {},
      SiteVisitsReportSchema,
      undefined,
      days === undefined ? undefined : { [SITE_VISITS_REPORT.daysParam]: String(days) },
    ),
  /** Operators only: the clubs on a complimentary plan, the soonest to end first. */
  listCompPlans: () => call('GET', API_PATHS.operatorCompPlans, {}, CompPlanListSchema),
  /** Operators only: the club plan free through `until` (product order item 9). */
  grantCompPlan: (request: CompPlanGrant) =>
    call(
      'POST',
      API_PATHS.operatorCompPlans,
      {},
      CompPlanSchema,
      CompPlanGrantSchema.parse(request),
    ),
});

/** Joining a club with an invite. */
export const joinRoutes = (call: ApiCall) => ({
  redeemInvite: async (request: RedeemInviteRequest) =>
    call(
      'POST',
      API_PATHS.redeemInvite,
      {},
      MemberSchema,
      RedeemInviteRequestSchema.parse(request),
    ),
});
