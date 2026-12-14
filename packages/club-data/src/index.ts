/**
 * @huntclub/club-data: the club cloud data layer behind the Lambda API.
 *
 * `createClubData(options)` returns every operation bound to one table. Each
 * operation takes the calling `Actor` first and enforces the rules in authz.ts.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { type ClubDataOptions, createCtx, type Ctx, DOCUMENT_CLIENT_OPTIONS } from './db';
import * as account from './repository/account';
import * as billing from './repository/billing';
import * as checkout from './repository/checkout';
import * as clubDeletion from './repository/clubDeletion';
import * as clubs from './repository/clubs';
import * as clubSecrets from './repository/clubSecrets';
import * as compPlans from './repository/compPlans';
import * as harvests from './repository/harvests';
import * as invites from './repository/invites';
import * as mapPacks from './repository/mapPacks';
import * as memberRemoval from './repository/memberRemoval';
import * as members from './repository/members';
import * as metrics from './repository/metrics';
import * as operator from './repository/operator';
import * as places from './repository/places';
import * as properties from './repository/properties';
import * as stripeEvents from './repository/stripeEvents';
import * as zones from './repository/zones';
import { deleteAccountEvents, recordActivity } from './accountEvents';

const STANDS = places.placeOperations('stand');

const OPERATIONS = {
  createClub: clubs.createClub,
  getClub: clubs.getClub,
  authorizeAddressSearch: clubs.authorizeAddressSearch,
  listMyClubs: clubs.listMyClubs,
  updateClub: clubs.updateClub,
  deleteClub: clubDeletion.deleteClub,
  getClubSecret: clubSecrets.getClubSecret,
  setClubSecret: clubSecrets.setClubSecret,

  listMembers: members.listMembers,
  addMember: members.addMember,
  updateMemberProfile: members.updateMemberProfile,
  setMemberAccess: members.setMemberAccess,
  removeMember: memberRemoval.removeMember,

  createInvite: invites.createInvite,
  listInvites: invites.listInvites,
  deleteInvite: invites.deleteInvite,
  redeemInvite: invites.redeemInvite,

  listProperties: properties.listProperties,
  createProperty: properties.createProperty,
  updateProperty: properties.updateProperty,
  deleteProperty: properties.deleteProperty,

  createZone: zones.createZone,
  listZones: zones.listZones,
  updateZone: zones.updateZone,
  deleteZone: zones.deleteZone,

  createStand: STANDS.create,
  listStands: STANDS.list,
  updateStand: STANDS.update,
  deleteStand: STANDS.delete,

  createHarvest: harvests.createHarvest,
  listHarvests: harvests.listHarvests,
  updateHarvest: harvests.updateHarvest,
  deleteHarvest: harvests.deleteHarvest,

  startMapPackBuild: mapPacks.startMapPackBuild,
  finishMapPack: mapPacks.finishMapPack,
  failMapPack: mapPacks.failMapPack,
  listMapPacks: mapPacks.listMapPacks,
  getPropertyForMapPack: mapPacks.getPropertyForMapPack,
  deleteMapPack: mapPacks.deleteMapPack,

  listPlans: billing.listPlans,
  putPlan: billing.putPlan,
  getSubscription: billing.getSubscription,
  getBillableClub: billing.getBillableClub,
  trialAvailable: billing.trialAvailable,
  claimTrial: billing.claimTrial,
  checkoutStartedAt: checkout.checkoutStartedAt,
  claimCheckout: checkout.claimCheckout,
  releaseCheckout: checkout.releaseCheckout,
  recordCheckoutStarted: checkout.recordCheckoutStarted,
  getEntitlement: billing.getEntitlement,
  applyStripeEvent: stripeEvents.applyStripeEvent,
  getStripeEvent: stripeEvents.getStripeEvent,

  seedPlans: billing.seedPlans,

  authorizeCompGrant: compPlans.authorizeCompGrant,
  grantCompPlan: compPlans.grantCompPlan,
  listCompPlans: compPlans.listCompPlans,
  endCompPlans: compPlans.endCompPlans,

  getOperatorStatus: operator.getOperatorStatus,
  listContactMessages: operator.listContactMessages,
  getSiteVisits: operator.getSiteVisits,

  writeMetricsSnapshots: metrics.writeMetricsSnapshots,
  getMetrics: metrics.getMetrics,

  deleteAccount: account.deleteAccount,
  deleteAccountEvents,

  recordActivity,
};

type Operations = typeof OPERATIONS;
type Bound<F> = F extends (ctx: Ctx, ...args: infer A) => infer R ? (...args: A) => R : never;
export type ClubData = { [K in keyof Operations]: Bound<Operations[K]> };

export function createClubData(options: ClubDataOptions): ClubData {
  const ctx = createCtx(options);
  return Object.fromEntries(
    Object.entries(OPERATIONS).map(([name, op]) => [
      name,
      (...args: unknown[]) => (op as (ctx: Ctx, ...a: unknown[]) => unknown)(ctx, ...args),
    ]),
  ) as ClubData;
}

/**
 * Production: the club data layer on a real table, with the default AWS credentials, the map
 * pack files' store where the Lambda deletes packs, the operator allow-list and the product
 * events (the club API, the map-pack builder).
 */
export function clubDataForTable(
  tableName: string,
  options: Pick<ClubDataOptions, 'packFiles' | 'operators' | 'events'> = {},
): ClubData {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), DOCUMENT_CLIENT_OPTIONS);
  return createClubData({ ...options, client, tableName });
}

export { seedDevClub, UAT_CLUB, type DevSeedInput, type DevSeedResult } from './seed/devClub';
export { ANONYMOUS, SERVICE, userActor, type Actor } from './actor';
export {
  POLICIES,
  can,
  isActiveMembership,
  isInternalClub,
  isOperator,
  type Access,
  type OperatorClaims,
  type Policy,
} from './authz';
export {
  cachedListParameter,
  cachedValue,
  type CachedList,
  NO_OPERATORS,
  OPERATOR_LIST_CACHE_MS,
  parseListParameter,
  type ListParameterOptions,
  type OperatorSubs,
} from './operators';
export { DOCUMENT_CLIENT_OPTIONS, type ClubDataOptions } from './db';
export { ClubDataError, isClubDataError } from './errors';
export { invalidMessage, validate } from './repository/common';
export type { PackFileStore } from './packFiles';
export type { ProductEventsOptions, UserProfile } from './productEvents';
export * from './table';
/** GSI1's partitions (infra scopes a Query of one, e.g. the beta list's, to it). */
export { gsi1Keys } from './items';
export { CLUB_STANDARD_PLAN_ID, PLACEHOLDER_PLANS } from './plans';
export { ClubProvisionSchema, type ClubProvision } from './repository/clubs';
export type { ApplyStripeEventResult } from './repository/stripeEvents';
export { SOLE_ADMIN_REFUSAL, type AccountDeleted } from './repository/account';
export type { Place } from './repository/places';
export { createTableInput } from './localTable';
export {
  createSiteFormStore,
  keyHash,
  siteFormStoreForTable,
  type ContactEntry,
  type SiteFormStore,
  type WaitlistEntry,
} from './siteForms';
export {
  createRateKeyer,
  RATE_SALT_ATTRIBUTE,
  RATE_SALT_BYTES,
  RATE_SALT_TTL_MS,
  type RateKeyer,
} from './rateKey';
export {
  createPageViewStore,
  PAGE_VIEW_COUNT,
  pageViewStoreForTable,
  type PageViewStore,
} from './siteAnalytics';
