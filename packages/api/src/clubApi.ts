/**
 * Club API (Lambda Function URL): JSON routes over @huntclub/club-data. Every route
 * but GET /plans needs a Cognito access token; permissions are club-data's authz.
 * Every request body is parsed once, here at the boundary, with the @huntclub/shared schema
 * its route declares (router runRoute); club-data checks its inputs again for its other callers. Errors: `{ error: { code, message } }` (ApiErrorBody).
 * Logs carry the method, the route pattern and the status only: never ids, bodies, or the
 * query string (the geocode route's carries an address).
 */
import {
  ANONYMOUS,
  ClubDataError,
  type ClubData,
  keyHash,
  SERVICE,
  type Actor,
  userActor,
  validate,
} from '@huntclub/club-data';
import {
  API_PATHS,
  type ApiPath,
  CheckoutRequestSchema,
  ClubCreateRequestSchema,
  ClubUpdateSchema,
  type ClubSecret,
  type ClubSecretResponse,
  type Entitlement,
  ClubSecretPutRequestSchema,
  BASEMAPS,
  type MapPackBuild,
  MAP_PACK_CLUB_INACTIVE,
  MapPackRequestSchema,
  type MapPackRequestResponse,
  estimateClubPack,
  GEOCODE,
  GeocodeQuerySchema,
  type GeocodeResponse,
  harvestCreateSchemaAt,
  harvestUpdateSchemaAt,
  hasClubFeatures,
  inviteCreateSchemaAt,
  isEntitledStatus,
  memberAccessUpdateSchemaAt,
  memberAddSchemaAt,
  MemberProfileUpdateSchema,
  OPERATOR_PAGING,
  SITE_VISITS_REPORT,
  PropertyCreateSchema,
  PropertyUpdateSchema,
  RedeemInviteRequestSchema,
  REQUEST_BODY_MAX_BYTES,
  StandCreateSchema,
  StandUpdateSchema,
  type SubscriptionResponse,
  ZoneCreateSchema,
  ZoneUpdateSchema,
} from '@huntclub/shared';
import type { EntitlementSigner } from '@huntclub/shared/entitlement-signer';
import { randomUUID } from 'node:crypto';
import type { TokenVerifier } from './auth';
import {
  type CheckoutConfig,
  createBillingPortal,
  createCheckout,
  type StripeApi,
} from './billing';
import { errorResponse, toErrorResponse } from './errors';
import { GEOCODE_HEADERS, geocodeAddress, type GeocodeFetch } from './geocode';
import {
  bearerToken,
  type FunctionUrlEvent,
  type Handler,
  jsonResponse,
  logLine,
  methodOf,
  rawBody,
} from './http';
import {
  type BodySchema,
  matchRoute,
  type ParamName,
  routesFor,
  runRoute,
  type Route,
} from './router';
import { z } from 'zod';

/** The user pool's own records: deleting an account's sign-in (Cognito AdminDeleteUser). */
export interface UserDirectory {
  /** Deletes the user (by Cognito `sub`); one already gone is no error. */
  deleteUser(userId: string): Promise<void>;
}

export interface ClubApiDeps {
  data: ClubData;
  verifier: TokenVerifier;
  /** Absent until wired (DELETE /me is then not_configured, before anything is deleted). */
  users?: UserDirectory;
  /** Stripe for Checkout; resolved lazily so other routes never read the API key. */
  stripe: () => Promise<StripeApi>;
  checkout: CheckoutConfig;
  /**
   * Signs entitlements for phones (key from SSM, read on first use). Absent, or failing (the key
   * not created yet), the entitlement goes unsigned and phones keep club features closed.
   */
  entitlementSigner?: () => Promise<EntitlementSigner>;
  /** Starts the map-pack builder Lambda (async); absent until it is deployed. */
  startMapPackBuild?: (build: MapPackBuild) => Promise<void>;
  now?: () => Date;
  newId?: () => string;
  /** How the geocode route reaches the Census (default: the runtime's fetch). */
  fetch?: GeocodeFetch;
}

/** A request as routes see it. The body is not here: a route declares its schema (router). */
interface Ctx {
  actor: Actor;
  /** The query string's parameters. */
  query: URLSearchParams;
  deps: ClubApiDeps;
}

const route = routesFor<Ctx>();
/** The API's clock, for the schemas that check dates against now (`...SchemaAt(now)`). */
const nowOf = (c: Ctx) => c.deps.now?.() ?? new Date();

const secretJson = (s: ClubSecret): ClubSecretResponse => ({
  ...s,
  channelKey: Buffer.from(s.channelKey).toString('base64'),
});

/** The API paths whose params are exactly `N` (e.g. a club collection, or one item in it). */
type PathWith<N extends string> = {
  [P in ApiPath]: [ParamName<P>] extends [N] ? ([N] extends [ParamName<P>] ? P : never) : never;
}[ApiPath];

/** CRUD routes for one club collection with the same shape (properties, stands, zones, harvests). */
function collectionRoutes<Create extends z.ZodType, Update extends z.ZodType>(
  paths: { collection: PathWith<'clubId'>; item: PathWith<'clubId' | 'id'> },
  schemas: { create: BodySchema<Ctx, Create>; update: BodySchema<Ctx, Update> },
  ops: {
    list: (actor: Actor, clubId: string) => Promise<unknown>;
    create: (actor: Actor, clubId: string, input: z.output<Create>) => Promise<unknown>;
    update: (actor: Actor, clubId: string, id: string, patch: z.output<Update>) => Promise<unknown>;
    remove: (actor: Actor, clubId: string, id: string) => Promise<void>;
  },
): Route<Ctx>[] {
  return [
    route({ method: 'GET', path: paths.collection, handle: (c, p) => ops.list(c.actor, p.clubId) }),
    route({
      method: 'POST',
      path: paths.collection,
      status: 201,
      body: schemas.create,
      handle: (c, p, body) => ops.create(c.actor, p.clubId, body),
    }),
    route({
      method: 'PATCH',
      path: paths.item,
      body: schemas.update,
      handle: (c, p, body) => ops.update(c.actor, p.clubId, p.id, body),
    }),
    route({
      method: 'DELETE',
      path: paths.item,
      status: 204,
      handle: (c, p) => ops.remove(c.actor, p.clubId, p.id),
    }),
  ];
}

/** Answers no browser or proxy may keep. */
const NO_STORE = { 'cache-control': 'no-store' } as const;

function routes(data: ClubData): Route<Ctx>[] {
  return [
    route({
      method: 'GET',
      path: API_PATHS.plans,
      access: 'public',
      handle: () => data.listPlans(ANONYMOUS),
    }),

    // The account itself (App Store 5.1.1(v)): its club data first (refused with sole_admin
    // while a club still needs it as its admin), then its sign-in. Sent again, it finishes.
    route({
      method: 'DELETE',
      path: API_PATHS.me,
      status: 204,
      handle: async (c) => {
        const { users } = c.deps;
        if (!users) throw new ClubDataError('not_configured', 'account deletion is not set up yet');
        const userId = c.actor.kind === 'user' ? c.actor.userId : '';
        const done = await data.deleteAccount(c.actor, userId);
        await users.deleteUser(userId);
        // Audit line: a one-way hash of the account id and counts, nothing else about the person.
        logLine({ msg: 'account_deleted', user: keyHash(userId), ...done });
      },
    }),

    // Clubs
    route({ method: 'GET', path: API_PATHS.myClubs, handle: (c) => data.listMyClubs(c.actor) }),
    route({
      method: 'POST',
      path: API_PATHS.clubs,
      status: 201,
      body: ClubCreateRequestSchema,
      // Provisioning: the caller becomes the first admin, up to CLUBS_PER_USER_MAX clubs per
      // account (club_limit). Features stay locked until the Stripe webhook records an entitled
      // subscription.
      handle: (c, _p, req) => {
        const userId = c.actor.kind === 'user' ? c.actor.userId : '';
        return data.createClub(SERVICE, { club: req.club, admin: { ...req.admin, userId } });
      },
    }),
    route({
      method: 'GET',
      path: API_PATHS.club,
      handle: (c, p) => data.getClub(c.actor, p.clubId),
    }),
    route({
      method: 'PATCH',
      path: API_PATHS.club,
      body: ClubUpdateSchema,
      handle: (c, p, patch) => data.updateClub(c.actor, p.clubId, patch),
    }),
    // Delete club (admins): refused with plan_active while its plan still bills. Audit line: the
    // club's id only (it names no person).
    route({
      method: 'DELETE',
      path: API_PATHS.club,
      status: 204,
      handle: async (c, p) => {
        await data.deleteClub(c.actor, p.clubId);
        logLine({ msg: 'club_deleted', club: p.clubId });
      },
    }),

    // Roster
    route({
      method: 'GET',
      path: API_PATHS.members,
      handle: (c, p) => data.listMembers(c.actor, p.clubId),
    }),
    route({
      method: 'POST',
      path: API_PATHS.members,
      status: 201,
      body: (c) => memberAddSchemaAt(nowOf(c)),
      handle: (c, p, member) => data.addMember(c.actor, p.clubId, member),
    }),
    route({
      method: 'PATCH',
      path: API_PATHS.member,
      body: MemberProfileUpdateSchema,
      handle: (c, p, patch) => data.updateMemberProfile(c.actor, p.clubId, p.userId, patch),
    }),
    route({
      method: 'PUT',
      path: API_PATHS.memberAccess,
      body: (c) => memberAccessUpdateSchemaAt(nowOf(c)),
      handle: (c, p, access) => data.setMemberAccess(c.actor, p.clubId, p.userId, access),
    }),
    // An admin removes someone, or a member leaves (their own id: Leave club).
    route({
      method: 'DELETE',
      path: API_PATHS.member,
      status: 204,
      handle: (c, p) => data.removeMember(c.actor, p.clubId, p.userId),
    }),

    // Invites
    route({
      method: 'GET',
      path: API_PATHS.invites,
      handle: (c, p) => data.listInvites(c.actor, p.clubId),
    }),
    route({
      method: 'POST',
      path: API_PATHS.invites,
      status: 201,
      body: (c) => inviteCreateSchemaAt(nowOf(c)),
      handle: (c, p, invite) => data.createInvite(c.actor, p.clubId, invite),
    }),
    route({
      method: 'DELETE',
      path: API_PATHS.invite,
      status: 204,
      handle: (c, p) => data.deleteInvite(c.actor, p.clubId, p.inviteId),
    }),
    route({
      method: 'POST',
      path: API_PATHS.redeemInvite,
      body: RedeemInviteRequestSchema,
      handle: (c, _p, { token, ...profile }) => data.redeemInvite(c.actor, token, profile),
    }),

    // Places and harvests (mesh ids are assigned by club-data)
    ...collectionRoutes(
      { collection: API_PATHS.properties, item: API_PATHS.property },
      { create: PropertyCreateSchema, update: PropertyUpdateSchema },
      {
        list: data.listProperties,
        create: data.createProperty,
        update: data.updateProperty,
        remove: data.deleteProperty,
      },
    ),
    ...collectionRoutes(
      { collection: API_PATHS.stands, item: API_PATHS.stand },
      { create: StandCreateSchema, update: StandUpdateSchema },
      {
        list: data.listStands,
        create: data.createStand,
        update: data.updateStand,
        remove: data.deleteStand,
      },
    ),
    // Zones, also at their path from before zones (areas) for apps that still call it.
    ...[
      { collection: API_PATHS.zones, item: API_PATHS.zone },
      { collection: API_PATHS.oldAppZones, item: API_PATHS.oldAppZone },
    ].flatMap((paths) =>
      collectionRoutes(
        paths,
        { create: ZoneCreateSchema, update: ZoneUpdateSchema },
        {
          list: data.listZones,
          create: data.createZone,
          update: data.updateZone,
          remove: data.deleteZone,
        },
      ),
    ),
    ...collectionRoutes(
      { collection: API_PATHS.harvests, item: API_PATHS.harvest },
      {
        create: (c: Ctx) => harvestCreateSchemaAt(nowOf(c)),
        update: (c: Ctx) => harvestUpdateSchemaAt(nowOf(c)),
      },
      {
        list: data.listHarvests,
        create: data.createHarvest,
        update: data.updateHarvest,
        remove: data.deleteHarvest,
      },
    ),
    route({
      method: 'GET',
      path: API_PATHS.mapPacks,
      handle: (c, p) => data.listMapPacks(c.actor, p.clubId),
    }),
    route({
      // Admin: build a map pack of one of the club's properties (one basemap) in the background.
      method: 'POST',
      path: API_PATHS.mapPacks,
      status: 202,
      // An empty body is an empty request, so the refusal names the field it needs.
      body: z.preprocess((body) => body ?? {}, MapPackRequestSchema),
      handle: async (c, p, request): Promise<MapPackRequestResponse> => {
        const { propertyId, ...build } = request;
        const { club, property } = await data.getPropertyForMapPack(c.actor, p.clubId, propertyId);
        const now = c.deps.now?.() ?? new Date();
        if (!hasClubFeatures(await data.getEntitlement(c.actor, club.id), now)) {
          throw new ClubDataError('club_inactive', MAP_PACK_CLUB_INACTIVE);
        }
        const { bounds, ...estimate } = estimateClubPack(property.boundary, build);
        if (estimate.overLimit) {
          throw new ClubDataError(
            'invalid',
            `the property is too big for one pack (${estimate.overLimit})`,
          );
        }
        if (!c.deps.startMapPackBuild) {
          throw new ClubDataError('not_configured', 'map packs are not set up yet');
        }
        // Records the pack as building and takes the club's build lock (409 if busy).
        const { minZoom, maxZoom, basemap } = build;
        const pack = await data.startMapPackBuild(
          c.actor,
          club.id,
          {
            propertyId: property.id,
            bounds,
            minZoom,
            maxZoom,
            source: BASEMAPS[basemap].source,
          },
          { id: (c.deps.newId ?? randomUUID)() },
        );
        try {
          await c.deps.startMapPackBuild({ clubId: club.id, packId: pack.id, bounds, ...build });
        } catch (error) {
          // Free the club again; the pack shows why.
          await data.failMapPack(SERVICE, club.id, pack.id, 'the build could not be started');
          throw error;
        }
        return { packId: pack.id, tiles: estimate.tiles, bytes: estimate.bytes };
      },
    }),

    // A street address for the club's map (any member): the web admin's search, which cannot
    // ask the Census itself (no CORS headers). The app asks the Census straight.
    route({
      method: 'GET',
      path: API_PATHS.geocode,
      headers: GEOCODE_HEADERS,
      handle: async (c, p): Promise<GeocodeResponse> => {
        await data.authorizeAddressSearch(c.actor, p.clubId);
        const address = validate(GeocodeQuerySchema, c.query.get(GEOCODE.queryParam) ?? '');
        return { results: await geocodeAddress(c.deps.fetch ?? fetch, address) };
      },
    }),

    // Radio key (admins only; base64 in JSON)
    route({
      method: 'GET',
      path: API_PATHS.secret,
      handle: async (c, p) => secretJson(await data.getClubSecret(c.actor, p.clubId)),
    }),
    route({
      method: 'PUT',
      path: API_PATHS.secret,
      body: ClubSecretPutRequestSchema,
      handle: async (c, p, { channelKey }) => {
        const key = Uint8Array.from(Buffer.from(channelKey, 'base64'));
        return secretJson(await data.setClubSecret(c.actor, p.clubId, key));
      },
    }),

    // Billing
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
      }),
    }),
    route({
      method: 'POST',
      path: API_PATHS.checkout,
      body: CheckoutRequestSchema,
      handle: async (c, p, { planId, interval }) => {
        const club = await data.getBillableClub(c.actor, p.clubId);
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
        const stripe = await c.deps.stripe();
        // Taken as this Checkout starts (not when Stripe reports it), so none gets past it.
        const trial = await data.claimTrial(c.actor, club.id);
        const url = await createCheckout(stripe, {
          clubId: club.id,
          planId,
          priceId,
          config: c.deps.checkout,
          trial,
          interval,
          // A club subscribing again stays one Stripe customer (one portal, one history).
          ...(current ? { customerId: current.stripeCustomerId } : {}),
        });
        return { url };
      },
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
        if (!subscription) throw new ClubDataError('not_found', 'no subscription yet');
        const url = await createBillingPortal(await c.deps.stripe(), {
          customerId: subscription.stripeCustomerId,
          returnUrl: c.deps.checkout.portalReturnUrl,
        });
        return { url };
      },
    }),

    // Operator (the product owner): read-only. club-data's authz decides (403 for anyone else);
    // never cached anywhere, since the messages are people's names, addresses and words.
    route({
      method: 'GET',
      path: API_PATHS.operatorMe,
      headers: NO_STORE,
      handle: (c) => data.getOperatorStatus(c.actor),
    }),
    route({
      method: 'GET',
      path: API_PATHS.operatorContactMessages,
      headers: NO_STORE,
      handle: (c) =>
        data.listContactMessages(c.actor, c.query.get(OPERATOR_PAGING.cursorParam) ?? undefined),
    }),
    route({
      method: 'GET',
      path: API_PATHS.operatorSiteVisits,
      headers: NO_STORE,
      handle: (c) =>
        data.getSiteVisits(c.actor, c.query.get(SITE_VISITS_REPORT.daysParam) ?? undefined),
    }),
  ];
}

/** The entitlement with its signed token, or as it is when it cannot be signed (logged). */
async function signedEntitlement(
  deps: ClubApiDeps,
  entitlement: Entitlement,
): Promise<Entitlement> {
  if (!entitlement.featuresUntil || !deps.entitlementSigner) return entitlement;
  try {
    return (await deps.entitlementSigner())(entitlement, deps.now?.() ?? new Date());
  } catch (error) {
    logLine({
      level: 'error',
      msg: 'entitlement_unsigned',
      error: error instanceof Error ? error.name : 'unknown',
    });
    return entitlement;
  }
}

function parseJson(event: FunctionUrlEvent): unknown {
  const bytes = rawBody(event);
  // Refused up front (a final 400), never left for DynamoDB's item limit to fail as internal.
  if (bytes.length > REQUEST_BODY_MAX_BYTES) {
    throw new ClubDataError('invalid', `body is over ${REQUEST_BODY_MAX_BYTES} bytes`);
  }
  const text = bytes.toString('utf8');
  if (text.trim() === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ClubDataError('invalid', 'body is not JSON');
  }
}

export function createClubApi(deps: ClubApiDeps): Handler {
  const table = routes(deps.data);
  return async (event) => {
    const method = methodOf(event);
    const path = event.rawPath ?? '/';
    const match = matchRoute(table, method, path);
    let status = 0;
    try {
      if (!match.route) {
        status = match.methodNotAllowed ? 405 : 404;
        return match.methodNotAllowed
          ? { ...errorResponse('not_found', 'method not allowed'), statusCode: 405 }
          : errorResponse('not_found', 'no such route');
      }
      let actor: Actor = ANONYMOUS;
      if (match.route.access !== 'public') {
        const token = bearerToken(event);
        const sub = token ? await deps.verifier.verify(token).catch(() => undefined) : undefined;
        if (!sub) throw new ClubDataError('not_authenticated', 'a valid access token is required');
        actor = userActor(sub);
      }
      const query = new URLSearchParams(event.rawQueryString ?? '');
      const result = await runRoute(
        match.route,
        { actor, query, deps },
        match.params,
        parseJson(event),
      );
      status = match.route.status ?? 200;
      return status === 204
        ? jsonResponse(204, undefined, match.route.headers)
        : jsonResponse(status, result, match.route.headers);
    } catch (error) {
      const response = toErrorResponse(error);
      status = response.statusCode;
      return response;
    } finally {
      // Route pattern, not the raw path: ids stay out of the logs.
      logLine({ msg: 'club-api', method, route: match.route?.path ?? 'unmatched', status });
    }
  };
}
