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
  type Actor,
  userActor,
} from '@huntclub/club-data';
import {
  type CompPlan,
  type CompPlanGrant,
  type MapPackBuild,
  REQUEST_BODY_MAX_BYTES,
} from '@huntclub/shared';
import type { EntitlementSigner } from '@huntclub/shared/entitlement-signer';
import type { TokenVerifier } from './auth';
import type { CheckoutConfig, StripeApi } from './billing';
import { errorResponse, toErrorResponse } from './errors';
import type { GeocodeFetch } from './geocode';
import {
  bearerToken,
  type FunctionUrlEvent,
  type Handler,
  jsonResponse,
  methodOf,
  rawBody,
} from './http';
import { log } from './log';
import { matchRoute, runRoute } from './router';
import { routes } from './routes';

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
  /**
   * An operator's complimentary plan grant, run by the comp-plans Lambda (compPlans.ts: the club
   * API may not write billing items) as that operator; absent: not_configured.
   */
  grantCompPlan?: (userId: string, request: CompPlanGrant) => Promise<CompPlan>;
  /** Starts the map-pack builder Lambda (async); absent until it is deployed. */
  startMapPackBuild?: (build: MapPackBuild) => Promise<void>;
  now?: () => Date;
  newId?: () => string;
  /** How the geocode route reaches the Census (default: the runtime's fetch). */
  fetch?: GeocodeFetch;
  /**
   * Product events of a signed-in account's request that succeeded (club-data recordActivity:
   * account_created, club_active_day for a request about a club the account is an active member
   * of, which it checks itself, so no route can count a day in someone else's club). Absent: none
   * recorded.
   */
  recordActivity?: ClubData['recordActivity'];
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
      // Public routes and refused requests record nothing; recording never fails the request.
      if (actor.kind === 'user') await deps.recordActivity?.(actor, match.params.clubId);
      return status === 204
        ? jsonResponse(204, undefined, match.route.headers)
        : jsonResponse(status, result, match.route.headers);
    } catch (error) {
      const response = toErrorResponse(error);
      status = response.statusCode;
      return response;
    } finally {
      // Route pattern, not the raw path: ids stay out of the logs.
      log.info('club-api', { method, route: match.route?.path ?? 'unmatched', status });
    }
  };
}
