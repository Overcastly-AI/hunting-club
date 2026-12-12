import type { FunctionUrlEvent, Handler } from '../http';

/** A Function URL event (payload 2.0) for tests. */
export function urlEvent(
  method: string,
  path: string,
  options: {
    body?: unknown;
    rawBody?: string;
    headers?: Record<string, string>;
    query?: Record<string, string>;
  } = {},
): FunctionUrlEvent {
  const body =
    options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  return {
    rawPath: path,
    ...(options.query ? { rawQueryString: new URLSearchParams(options.query).toString() } : {}),
    headers: options.headers ?? {},
    ...(body === undefined ? {} : { body }),
    isBase64Encoded: false,
    requestContext: { http: { method } },
  };
}

/** Sends one request to a handler (with a bearer token, if given): its status and parsed body. */
export async function callApi(
  handler: Handler,
  method: string,
  path: string,
  opts: { token?: string | undefined; body?: unknown; rawBody?: string } = {},
) {
  const res = await handler(
    urlEvent(method, path, {
      ...(opts.body !== undefined ? { body: opts.body } : {}),
      ...(opts.rawBody !== undefined ? { rawBody: opts.rawBody } : {}),
      headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {},
    }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests read any field
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : undefined };
}
