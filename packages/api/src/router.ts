import { validate } from '@huntclub/club-data';
import { idSchema, userIdSchema } from '@huntclub/shared';
import type { z } from 'zod';

/**
 * The schema of each `:param` a route may name (API_PATHS). A user is a Cognito `sub`
 * (userIdSchema), everything else a UUID. A param not listed here matches nothing.
 */
export const PARAM_SCHEMAS: Readonly<Record<string, z.ZodType<string>>> = {
  clubId: idSchema,
  userId: userIdSchema,
  inviteId: idSchema,
  id: idSchema,
};

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** The `:param` names in a path template, e.g. `'clubId' | 'userId'`. */
export type ParamName<P extends string> = P extends `${string}:${infer Name}/${infer Rest}`
  ? Name | ParamName<`/${Rest}`>
  : P extends `${string}:${infer Name}`
    ? Name
    : never;

/** A route's params, typed from its path template (`Params<'/clubs/:clubId'>`). */
export type Params<P extends string> = { readonly [K in ParamName<P>]: string };

/**
 * A route's request body schema: the shared zod schema itself, or a factory for one that needs
 * the request's context (the `...SchemaAt(now)` schemas).
 */
export type BodySchema<C, S extends z.ZodType = z.ZodType> = S | ((ctx: C) => S);

interface RouteBase<P extends string> {
  method: Method;
  /** e.g. `/clubs/:clubId/stands/:id`. Every `:param` is checked by its PARAM_SCHEMAS entry. */
  path: P;
  /** `public` routes run without a token (only the plan list). */
  access?: 'public';
  /** Status for success (default 200; 204 sends no body). */
  status?: number;
  /** Headers on a success (e.g. caching); errors never carry them. */
  headers?: Readonly<Record<string, string>>;
}

/**
 * A route as it is written: params typed from `path`, and the body, when the route takes one,
 * parsed with `body` before `handle` runs (a route without `body` never sees the request's).
 */
export interface RouteDef<C, P extends string, S extends z.ZodType> extends RouteBase<P> {
  body?: BodySchema<C, S>;
  handle(ctx: C, params: Params<P>, body: z.output<S>): Promise<unknown>;
}

/** A route in the table (types erased; runRoute parses the body before handle sees it). */
export interface Route<C> extends RouteBase<string> {
  body?: BodySchema<C>;
  handle(ctx: C, params: Readonly<Record<string, string>>, body: unknown): Promise<unknown>;
}

/** Route definitions for a context: `const route = routesFor<Ctx>()`, then `route({...})`. */
export const routesFor =
  <C>() =>
  <const P extends string, S extends z.ZodType = z.ZodNever>(def: RouteDef<C, P, S>): Route<C> =>
    // Sound: matchRoute only matches a path with every param of the template, and runRoute
    // passes handle exactly what `body` parsed.
    def as unknown as Route<C>;

/**
 * Runs a matched route: its body schema parses the request body first, so a malformed one is
 * a 400 (club-data's validate: field names only, never what was sent) before any data is read.
 */
export async function runRoute<C>(
  route: Route<C>,
  ctx: C,
  params: Readonly<Record<string, string>>,
  body: unknown,
): Promise<unknown> {
  const schema = typeof route.body === 'function' ? route.body(ctx) : route.body;
  return route.handle(ctx, params, schema ? validate(schema, body) : undefined);
}

export type Match<C> =
  | { route: Route<C>; params: Record<string, string> }
  | { route?: undefined; methodNotAllowed: boolean };

/** Finds the route for a request; a param its schema (PARAM_SCHEMAS) refuses doesn't match. */
export function matchRoute<C>(routes: readonly Route<C>[], method: string, path: string): Match<C> {
  const parts = path.replace(/\/+$/, '').split('/');
  let pathMatched = false;
  for (const route of routes) {
    const pattern = route.path.split('/');
    if (pattern.length !== parts.length) continue;
    const params: Record<string, string> = {};
    const ok = pattern.every((seg, i) => {
      const part = parts[i]!;
      if (!seg.startsWith(':')) return seg === part;
      const name = seg.slice(1);
      params[name] = part;
      return PARAM_SCHEMAS[name]?.safeParse(part).success ?? false;
    });
    if (!ok) continue;
    if (route.method === method) return { route, params };
    pathMatched = true;
  }
  return { methodNotAllowed: pathMatched };
}
