import type { Actor } from '@huntclub/club-data';
import type { ApiPath } from '@huntclub/shared';
import type { z } from 'zod';
import type { BodySchema, ParamName, Route } from '../router';
import { type Ctx, route } from './context';

/** The API paths whose params are exactly `N` (e.g. a club collection, or one item in it). */
type PathWith<N extends string> = {
  [P in ApiPath]: [ParamName<P>] extends [N] ? ([N] extends [ParamName<P>] ? P : never) : never;
}[ApiPath];

/** CRUD routes for one club collection with the same shape (properties, stands, zones, harvests). */
export function collectionRoutes<Create extends z.ZodType, Update extends z.ZodType>(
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
