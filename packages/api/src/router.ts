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

export interface Route<C> {
  method: Method;
  /** e.g. `/clubs/:clubId/stands/:id`. Every `:param` is checked by its PARAM_SCHEMAS entry. */
  path: string;
  /** `public` routes run without a token (only the plan list). */
  access?: 'public';
  /** Status for success (default 200; 204 sends no body). */
  status?: number;
  /** Headers on a success (e.g. caching); errors never carry them. */
  headers?: Readonly<Record<string, string>>;
  handle(ctx: C, params: Record<string, string>): Promise<unknown>;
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
