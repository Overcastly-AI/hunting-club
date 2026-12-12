import { type ClubData, SERVICE } from '@huntclub/club-data';
import { API_PATHS, ClubCreateRequestSchema, ClubUpdateSchema } from '@huntclub/shared';
import { logLine } from '../http';
import type { Route } from '../router';
import { type Ctx, route } from './context';

/** Clubs: the caller's own, creating one, and one club's settings. */
export function clubRoutes(data: ClubData): Route<Ctx>[] {
  return [
    route({ method: 'GET', path: API_PATHS.myClubs, handle: (c) => data.listMyClubs(c.actor) }),
    route({
      method: 'POST',
      path: API_PATHS.clubs,
      status: 201,
      body: ClubCreateRequestSchema,
      // Provisioning: the caller becomes the first admin, up to CLUBS_PER_USER_MAX clubs per
      // account (club_limit). Features stay locked until the Stripe webhook records an entitled
      // subscription.
      handle: (c, _p, req) => {
        const userId = c.actor.kind === 'user' ? c.actor.userId : '';
        return data.createClub(SERVICE, { club: req.club, admin: { ...req.admin, userId } });
      },
    }),
    route({
      method: 'GET',
      path: API_PATHS.club,
      handle: (c, p) => data.getClub(c.actor, p.clubId),
    }),
    route({
      method: 'PATCH',
      path: API_PATHS.club,
      body: ClubUpdateSchema,
      handle: (c, p, patch) => data.updateClub(c.actor, p.clubId, patch),
    }),
    // Delete club (admins): refused with plan_active while its plan still bills. Audit line: the
    // club's id only (it names no person).
    route({
      method: 'DELETE',
      path: API_PATHS.club,
      status: 204,
      handle: async (c, p) => {
        await data.deleteClub(c.actor, p.clubId);
        logLine({ msg: 'club_deleted', club: p.clubId });
      },
    }),
  ];
}
