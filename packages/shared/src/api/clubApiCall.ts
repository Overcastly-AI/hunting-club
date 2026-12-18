// The club API client's one request (apiClient.ts): the token, the deadline, one retry after a
// refreshed sign-in, and the answer read with the route's schema.
import { z } from 'zod';
import { type ApiPath, apiPath } from './apiPaths';
import { type ApiErrorBody, type SoleAdminClub, SoleAdminClubSchema } from './api';
import { CLUB_API_ERRORS, type ClubApiError } from '../enums';
import { DeadlinePassed, type FetchLike, readJson, REQUEST_TIMEOUT_MS, withDeadline } from './http';

import { ClubApiRequestError } from './clubApiErrors';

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

/** One club API request: `params` fill the path template, `query` the search, `body` is sent as JSON. */
export type ApiCall = <S extends z.ZodType>(
  method: string,
  template: ApiPath,
  params: Record<string, string>,
  response: S,
  body?: unknown,
  query?: Record<string, string>,
) => Promise<z.output<S>>;

/** A club's own routes' path params. */
export const clubParams = (clubId: string) => ({ clubId });

type Request = {
  method: string;
  template: ApiPath;
  params: Record<string, string>;
  body: unknown;
  search: string;
};

type Answer = { status: number; json: unknown; readable: boolean };

/** One request and its answer, read in full within the time allowed. */
async function attempt(options: ClubApiClientOptions, request: Request): Promise<Answer> {
  const { method, template, params, body, search } = request;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const token = await options.accessToken();
  const headers: Record<string, string> = { accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  try {
    return await withDeadline(timeoutMs, async (signal) => {
      const res = await options.fetch(`${options.baseUrl}${apiPath(template, params)}${search}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal,
      });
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
}

/** The route's answer, parsed by its schema; else the error it is. */
function readAnswer<S extends z.ZodType>(
  { status, json, readable }: Answer,
  response: S,
): z.output<S> {
  if (!readable) throw new ClubApiRequestError('bad_response', status);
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

/** The client's `call`: one attempt, and one more after a 401 the sign-in could refresh. */
export function createApiCall(options: ClubApiClientOptions): ApiCall {
  return async (method, template, params, response, body, query) => {
    const search = query ? `?${new URLSearchParams(query).toString()}` : '';
    const request: Request = { method, template, params, body, search };
    let answer = await attempt(options, request);
    if (answer.status === 401 && options.refresh && (await options.refresh())) {
      answer = await attempt(options, request);
    }
    return readAnswer(answer, response);
  };
}
