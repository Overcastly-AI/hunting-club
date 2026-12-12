import type { SmokeFetch } from './context';

/** The CORS request a browser would make before the real one. */
export interface PreflightRequest {
  method: string;
  headers: string;
}

/** A CORS preflight (OPTIONS) to `url` from `origin`. */
export const preflight = (
  fetch: SmokeFetch,
  url: string,
  origin: string,
  request: PreflightRequest,
) =>
  fetch(url, {
    method: 'OPTIONS',
    headers: {
      origin,
      'access-control-request-method': request.method,
      'access-control-request-headers': request.headers,
    },
  });

/** The club API's preflight: a signed-in GET from the admin. */
export const CLUB_API_PREFLIGHT: PreflightRequest = { method: 'GET', headers: 'authorization' };
