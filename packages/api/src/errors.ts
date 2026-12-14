import { ClubDataError } from '@huntclub/club-data';
import type { ApiErrorBody, ClubApiError } from '@huntclub/shared';
import { type FunctionUrlResult, jsonResponse } from './http';
import { errorFields, log } from './log';

/** HTTP status for every API error code (exhaustive: adding a code fails the typecheck). */
export const ERROR_STATUS: Record<ClubApiError, number> = {
  not_authenticated: 401,
  forbidden: 403,
  no_club_access: 403,
  not_found: 404,
  invalid: 400,
  conflict: 409,
  map_changed: 409,
  changed: 409,
  last_admin: 409,
  sole_admin: 409,
  plan_active: 409,
  invite_not_found: 404,
  invite_expired: 410,
  invite_used_up: 410,
  club_inactive: 403,
  club_full: 409,
  app_update_required: 409,
  member_removed: 403,
  club_limit: 409,
  checkout_open: 409,
  not_configured: 503,
  upstream: 502,
  rate_limited: 429,
  internal: 500,
};

export function errorResponse(
  code: ClubApiError,
  message: string = code,
  clubs?: ApiErrorBody['error']['clubs'],
): FunctionUrlResult {
  const body: ApiErrorBody = { error: { code, message, ...(clubs ? { clubs } : {}) } };
  return jsonResponse(ERROR_STATUS[code], body);
}

/**
 * Known errors keep their code (and the clubs a `sole_admin` refusal names); anything else is
 * logged (name only) and becomes 500.
 */
export function toErrorResponse(error: unknown): FunctionUrlResult {
  if (error instanceof ClubDataError)
    return errorResponse(error.code, error.message, error.clubs && [...error.clubs]);
  log.error('unhandled', errorFields(error));
  return errorResponse('internal');
}
