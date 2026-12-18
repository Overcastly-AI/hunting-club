// The club API client's errors and the words for them (apiClient.ts).
import type { SoleAdminClub } from './api';
import type { ClubApiError } from '../enums';
import { errorText, NO_CONNECTION } from '../copy/errorCopy';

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
