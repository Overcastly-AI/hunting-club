// Typed client for the club API (packages/api). One client for the app and the web
// admin: paths come from API_PATHS, request bodies are checked and responses parsed
// with the same zod schemas the server uses.
import { z } from 'zod';
import { API_PATHS, type ApiPath, apiPath } from './apiPaths';
import {
  type ApiErrorBody,
  type CheckoutRequest,
  CheckoutRequestSchema,
  CheckoutResponseSchema,
  BillingPortalResponseSchema,
  type ClubCreateRequest,
  ClubCreateRequestSchema,
  type ClubSecretPutRequest,
  ClubSecretPutRequestSchema,
  ClubSecretResponseSchema,
  EntitlementSchema,
  type MapPackRequest,
  MapPackRequestResponseSchema,
  MapPackRequestSchema,
  MyClubSchema,
  type RedeemInviteRequest,
  RedeemInviteRequestSchema,
  type SoleAdminClub,
  SoleAdminClubSchema,
  SubscriptionResponseSchema,
} from './api';
import {
  type PropertyCreate,
  PropertyCreateSchema,
  PropertySchema,
  type PropertyUpdate,
  PropertyUpdateSchema,
  type ZoneCreate,
  ZoneCreateSchema,
  ZoneSchema,
  type ZoneUpdate,
  ZoneUpdateSchema,
  type HarvestCreate,
  harvestCreateSchemaAt,
  HarvestSchema,
  type HarvestUpdate,
  harvestUpdateSchemaAt,
  ClubSchema,
  type ClubUpdate,
  ClubUpdateSchema,
  type InviteCreate,
  InviteCreateSchema,
  InviteSchema,
  MapPackSchema,
  type MemberProfileUpdate,
  MemberProfileUpdateSchema,
  type MemberAccessUpdate,
  MemberAccessUpdateSchema,
  MemberSchema,
  PlanSchema,
  type StandCreate,
  StandCreateSchema,
  StandSchema,
  type StandUpdate,
  StandUpdateSchema,
} from './club';
import { CLUB_API_ERRORS, type ClubApiError } from './enums';
import { GEOCODE, GeocodeResponseSchema } from './geocode';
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
} from './operator';
import { errorText, NO_CONNECTION } from './errorCopy';
import { DeadlinePassed, type FetchLike, readJson, REQUEST_TIMEOUT_MS, withDeadline } from './http';

/**
 * Why something did not load, naming what (UI Director, 2026-12-11: say what failed and why,
 * never "Could not load this."): no connection, the club service's own fault, or neither.
 * `what` reads in a sentence: "the roster", "your club".
 */
export function loadFailedMessage(what: string, error: unknown): string {
  if (error instanceof ClubApiRequestError) {
    if (error.code === 'network')
      return errorText(`No connection, so ${what} couldn't load.`, 'Reconnect and try again.');
    if (error.status >= 500 || error.code === 'bad_response')
      return errorText(`The club service had a problem loading ${what}.`);
  }
  return errorText(`Couldn't load ${what}.`);
}

/**
 * Why a change or request did not go through: no connection, else `failed`, the copy module's own
 * words for it (an `errorText`: "Could not save your name. Try again."). Never the club service's
 * own words.
 */
export function requestFailedMessage(failed: string, error: unknown): string {
  return isNetworkError(error) ? NO_CONNECTION : failed;
}

/** The club service could not be reached (no connection, or no answer in time). */
export const isNetworkError = (error: unknown): boolean =>
  error instanceof ClubApiRequestError && error.code === 'network';

/**
 * A failed API call: the server's error code, or `network` / `bad_response`. `clubs`: the clubs a
 * `sole_admin` refusal names (empty for every other error).
 */
export class ClubApiRequestError extends Error {
  constructor(
    readonly code: ClubApiError | 'network' | 'bad_response',
    readonly status: number,
    message: string = code,
    readonly clubs: readonly SoleAdminClub[] = [],
  ) {
    super(message);
    this.name = 'ClubApiRequestError';
  }
}

export interface ClubApiClientOptions {
  /** Club API base URL (no trailing slash). */
  baseUrl: string;
  fetch: FetchLike;
  /** Current access token (undefined when signed out: only public routes work). */
  accessToken: () => Promise<string | undefined>;
  /** Called once on a 401; return true after refreshing the token to retry. */
  refresh?: () => Promise<boolean>;
  /** How long one request may take (REQUEST_TIMEOUT_MS unless given; tests shorten it). */
  timeoutMs?: number;
}

const errorCode = (body: unknown): ClubApiError | undefined => {
  const code = (body as Partial<ApiErrorBody> | undefined)?.error?.code;
  return CLUB_API_ERRORS.find((c) => c === code);
};

/** The clubs an error body names (a `sole_admin` refusal); none when absent or malformed. */
const errorClubs = (body: unknown): SoleAdminClub[] => {
  const parsed = z
    .array(SoleAdminClubSchema)
    .safeParse((body as Partial<ApiErrorBody> | undefined)?.error?.clubs);
  return parsed.success ? parsed.data : [];
};

export function createClubApiClient(options: ClubApiClientOptions) {
  async function call<S extends z.ZodType>(
    method: string,
    template: ApiPath,
    params: Record<string, string>,
    response: S,
    body?: unknown,
    query?: Record<string, string>,
  ): Promise<z.output<S>> {
    const search = query ? `?${new URLSearchParams(query).toString()}` : '';
    const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
    /** One request and its answer, read in full within the time allowed. */
    const attempt = async () => {
      const token = await options.accessToken();
      const headers: Record<string, string> = { accept: 'application/json' };
      if (token) headers.authorization = `Bearer ${token}`;
      if (body !== undefined) headers['content-type'] = 'application/json';
      try {
        return await withDeadline(timeoutMs, async (signal) => {
          const res = await options.fetch(
            `${options.baseUrl}${apiPath(template, params)}${search}`,
            {
              method,
              headers,
              ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
              signal,
            },
          );
          try {
            return { status: res.status, json: await readJson(res), readable: true };
          } catch {
            return { status: res.status, json: undefined, readable: false };
          }
        });
      } catch (e) {
        const message =
          e instanceof DeadlinePassed
            ? 'the club service did not answer in time'
            : 'no connection to the club service';
        throw new ClubApiRequestError('network', 0, message);
      }
    };
    let answer = await attempt();
    if (answer.status === 401 && options.refresh && (await options.refresh())) {
      answer = await attempt();
    }
    const { status, json } = answer;
    if (!answer.readable) throw new ClubApiRequestError('bad_response', status);
    if (status >= 400) {
      const code = errorCode(json) ?? 'bad_response';
      throw new ClubApiRequestError(
        code,
        status,
        (json as ApiErrorBody | undefined)?.error?.message,
        errorClubs(json),
      );
    }
    const parsed = response.safeParse(json);
    if (!parsed.success) throw new ClubApiRequestError('bad_response', status);
    return parsed.data;
  }

  const club = (clubId: string) => ({ clubId });
  return {
    listPlans: () => call('GET', API_PATHS.plans, {}, z.array(PlanSchema)),
    listMyClubs: () => call('GET', API_PATHS.myClubs, {}, z.array(MyClubSchema)),
    /**
     * Deletes the signed-in account and what the club service keeps about it. Refused with
     * `sole_admin` (the error's `clubs`) while it is the only admin of a club that needs one.
     */
    deleteMyAccount: () => call('DELETE', API_PATHS.me, {}, z.undefined()),
    /** Starts a club; the caller becomes its first admin. */
    createClub: async (request: ClubCreateRequest) =>
      call('POST', API_PATHS.clubs, {}, ClubSchema, ClubCreateRequestSchema.parse(request)),
    getClub: (clubId: string) => call('GET', API_PATHS.club, club(clubId), ClubSchema),
    /**
     * Admin: deletes the club and everything the club service keeps for it (Delete club). Refused
     * with `plan_active` while its plan still bills (cancel it on Billing first).
     */
    deleteClub: (clubId: string) => call('DELETE', API_PATHS.club, club(clubId), z.undefined()),
    /** Admin: changes the club's name, region or overdue grace. */
    updateClub: async (clubId: string, patch: ClubUpdate) =>
      call('PATCH', API_PATHS.club, club(clubId), ClubSchema, ClubUpdateSchema.parse(patch)),
    listMembers: (clubId: string) =>
      call('GET', API_PATHS.members, club(clubId), z.array(MemberSchema)),
    /** Name and initials: a member's own (any member), or anyone's (admins). */
    updateMemberProfile: async (clubId: string, userId: string, patch: MemberProfileUpdate) =>
      call(
        'PATCH',
        API_PATHS.member,
        { clubId, userId },
        MemberSchema,
        MemberProfileUpdateSchema.parse(patch),
      ),
    /**
     * Admin: a member's role and guest pass end. The club keeps one admin (refused `last_admin`).
     * The club API holds the pass to a year from its own clock.
     */
    setMemberAccess: async (clubId: string, userId: string, access: MemberAccessUpdate) =>
      call(
        'PUT',
        API_PATHS.memberAccess,
        { clubId, userId },
        MemberSchema,
        MemberAccessUpdateSchema.parse(access),
      ),
    /**
     * Admin: takes someone off the roster; or, with their own id, a member leaves (Leave club).
     * The club's only admin can't leave: `sole_admin` while others are on it, `last_admin` alone.
     */
    removeMember: (clubId: string, userId: string) =>
      call('DELETE', API_PATHS.member, { clubId, userId }, z.undefined()),
    /** Admin: the club's invites, used or not (Needs you counts the unused ones). */
    listInvites: (clubId: string) =>
      call('GET', API_PATHS.invites, club(clubId), z.array(InviteSchema)),
    createInvite: async (clubId: string, request: InviteCreate) =>
      call(
        'POST',
        API_PATHS.invites,
        club(clubId),
        InviteSchema,
        InviteCreateSchema.parse(request),
      ),
    /** Admin: revokes an invite; its QR code and link no longer let anyone join. */
    revokeInvite: (clubId: string, inviteId: string) =>
      call('DELETE', API_PATHS.invite, { clubId, inviteId }, z.undefined()),
    listProperties: (clubId: string) =>
      call('GET', API_PATHS.properties, club(clubId), z.array(PropertySchema)),
    /** Admin: adds a property (its line checked by the shared rule first). */
    createProperty: async (clubId: string, property: PropertyCreate) =>
      call(
        'POST',
        API_PATHS.properties,
        club(clubId),
        PropertySchema,
        PropertyCreateSchema.parse(property),
      ),
    /** Admin: renames a property, redraws its line or types its deeded acreage. */
    updateProperty: async (clubId: string, id: string, patch: PropertyUpdate) =>
      call(
        'PATCH',
        API_PATHS.property,
        { clubId, id },
        PropertySchema,
        PropertyUpdateSchema.parse(patch),
      ),
    /** Admin: removes a property. */
    deleteProperty: (clubId: string, id: string) =>
      call('DELETE', API_PATHS.property, { clubId, id }, z.undefined()),
    listStands: (clubId: string) =>
      call('GET', API_PATHS.stands, club(clubId), z.array(StandSchema)),
    /** Admin: places a stand (the server assigns its id and radio id). */
    createStand: async (clubId: string, stand: StandCreate) =>
      call('POST', API_PATHS.stands, club(clubId), StandSchema, StandCreateSchema.parse(stand)),
    /** Admin: moves, renames or retypes a stand. */
    updateStand: async (clubId: string, id: string, patch: StandUpdate) =>
      call('PATCH', API_PATHS.stand, { clubId, id }, StandSchema, StandUpdateSchema.parse(patch)),
    /** Admin: removes a stand. */
    deleteStand: (clubId: string, id: string) =>
      call('DELETE', API_PATHS.stand, { clubId, id }, z.undefined()),
    listZones: (clubId: string) => call('GET', API_PATHS.zones, club(clubId), z.array(ZoneSchema)),
    /** Admin: adds a zone (its shape checked by the shared rule first). */
    createZone: async (clubId: string, zone: ZoneCreate) =>
      call('POST', API_PATHS.zones, club(clubId), ZoneSchema, ZoneCreateSchema.parse(zone)),
    /** Admin: renames a zone or redraws it. */
    updateZone: async (clubId: string, id: string, patch: ZoneUpdate) =>
      call('PATCH', API_PATHS.zone, { clubId, id }, ZoneSchema, ZoneUpdateSchema.parse(patch)),
    /** Admin: removes a zone. */
    deleteZone: (clubId: string, id: string) =>
      call('DELETE', API_PATHS.zone, { clubId, id }, z.undefined()),
    /** The club's harvests the caller may see (their own, plus everyone's shared ones). */
    listHarvests: (clubId: string) =>
      call('GET', API_PATHS.harvests, club(clubId), z.array(HarvestSchema)),
    /**
     * Shares the caller's harvest with the club (the web's Harvests page and its CSV list it).
     * With the phone's `id` a create sent again returns the harvest as saved, never a second one.
     * Dated by the caller's clock, with the shared allowance for a phone's clock running ahead.
     */
    createHarvest: async (clubId: string, harvest: HarvestCreate) =>
      call(
        'POST',
        API_PATHS.harvests,
        club(clubId),
        HarvestSchema,
        harvestCreateSchemaAt(new Date()).parse(harvest),
      ),
    /** The caller edits, shares or withdraws their own harvest. */
    updateHarvest: async (clubId: string, id: string, patch: HarvestUpdate) =>
      call(
        'PATCH',
        API_PATHS.harvest,
        { clubId, id },
        HarvestSchema,
        harvestUpdateSchemaAt(new Date()).parse(patch),
      ),
    getEntitlement: (clubId: string) =>
      call('GET', API_PATHS.entitlement, club(clubId), EntitlementSchema),
    getSubscription: (clubId: string) =>
      call('GET', API_PATHS.subscription, club(clubId), SubscriptionResponseSchema),
    /** Stripe Checkout for the club's subscription; redirect the browser to `url`. */
    startCheckout: async (clubId: string, request: CheckoutRequest) =>
      call(
        'POST',
        API_PATHS.checkout,
        club(clubId),
        CheckoutResponseSchema,
        CheckoutRequestSchema.parse(request),
      ),
    /** Stripe's customer portal for the club's subscription; redirect the browser to `url`. */
    openBillingPortal: (clubId: string) =>
      call('POST', API_PATHS.billingPortal, club(clubId), BillingPortalResponseSchema),
    getClubSecret: (clubId: string) =>
      call('GET', API_PATHS.secret, club(clubId), ClubSecretResponseSchema),
    /**
     * Admin: resets the club's radio key to a new one the admin's app or browser made
     * (`newClubChannelKey` in @huntclub/mesh); the key's version goes up. Old Club QR codes stop
     * working. Never log the request or the answer.
     */
    resetClubKey: async (clubId: string, request: ClubSecretPutRequest) =>
      call(
        'PUT',
        API_PATHS.secret,
        club(clubId),
        ClubSecretResponseSchema,
        ClubSecretPutRequestSchema.parse(request),
      ),
    listMapPacks: (clubId: string) =>
      call('GET', API_PATHS.mapPacks, club(clubId), z.array(MapPackSchema)),
    /** Admin: starts building a property's pack for one basemap; it is listed once built. */
    requestMapPack: async (clubId: string, request: MapPackRequest) =>
      call(
        'POST',
        API_PATHS.mapPacks,
        club(clubId),
        MapPackRequestResponseSchema,
        MapPackRequestSchema.parse(request),
      ),
    /** Any member: a street address on the club's map, looked up by the Census (the web admin). */
    geocodeAddress: async (clubId: string, address: string) =>
      (
        await call('GET', API_PATHS.geocode, club(clubId), GeocodeResponseSchema, undefined, {
          [GEOCODE.queryParam]: address,
        })
      ).results,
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
    redeemInvite: async (request: RedeemInviteRequest) =>
      call(
        'POST',
        API_PATHS.redeemInvite,
        {},
        MemberSchema,
        RedeemInviteRequestSchema.parse(request),
      ),
  };
}

export type ClubApiClient = ReturnType<typeof createClubApiClient>;
