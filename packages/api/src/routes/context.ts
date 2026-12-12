import { routesFor } from '../router';
import type { Actor } from '@huntclub/club-data';
import type { ClubApiDeps } from '../clubApi';

/** A request as routes see it. The body is not here: a route declares its schema (router). */
export interface Ctx {
  actor: Actor;
  /** The query string's parameters. */
  query: URLSearchParams;
  deps: ClubApiDeps;
}

export const route = routesFor<Ctx>();
/** The API's clock, for the schemas that check dates against now (`...SchemaAt(now)`). */
export const nowOf = (c: Ctx) => c.deps.now?.() ?? new Date();
