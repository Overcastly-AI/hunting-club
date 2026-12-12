import { ANONYMOUS, ClubDataError, type ClubData, keyHash } from '@huntclub/club-data';
import { API_PATHS } from '@huntclub/shared';
import { log } from '../log';
import type { Route } from '../router';
import { type Ctx, route } from './context';

/** The public plan list, then the account itself. */
export function accountRoutes(data: ClubData): Route<Ctx>[] {
  return [
    route({
      method: 'GET',
      path: API_PATHS.plans,
      access: 'public',
      handle: () => data.listPlans(ANONYMOUS),
    }),

    // The account itself (App Store 5.1.1(v)): its club data first (refused with sole_admin
    // while a club still needs it as its admin), then its sign-in. Sent again, it finishes.
    route({
      method: 'DELETE',
      path: API_PATHS.me,
      status: 204,
      handle: async (c) => {
        const { users } = c.deps;
        if (!users) throw new ClubDataError('not_configured', 'account deletion is not set up yet');
        const userId = c.actor.kind === 'user' ? c.actor.userId : '';
        const done = await data.deleteAccount(c.actor, userId);
        await users.deleteUser(userId);
        // Its product events again, now that no new request can record one (club-data
        // productEvents.ts): one recorded while it was being deleted is not left behind.
        await data.deleteAccountEvents(c.actor, userId);
        // Audit line: a one-way hash of the account id and counts, nothing else about the person.
        log.info('account_deleted', { user: keyHash(userId), ...done });
      },
    }),
  ];
}
