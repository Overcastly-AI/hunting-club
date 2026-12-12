import type { ClubData } from '@huntclub/club-data';
import { API_PATHS, OPERATOR_PAGING, SITE_VISITS_REPORT } from '@huntclub/shared';
import type { Route } from '../router';
import { type Ctx, route } from './context';

/** Answers no browser or proxy may keep. */
const NO_STORE = { 'cache-control': 'no-store' } as const;

/**
 * Operator (the product owner): read-only. club-data's authz decides (403 for anyone else);
 * never cached anywhere, since the messages are people's names, addresses and words.
 */
export function operatorRoutes(data: ClubData): Route<Ctx>[] {
  return [
    route({
      method: 'GET',
      path: API_PATHS.operatorMe,
      headers: NO_STORE,
      handle: (c) => data.getOperatorStatus(c.actor),
    }),
    route({
      method: 'GET',
      path: API_PATHS.operatorContactMessages,
      headers: NO_STORE,
      handle: (c) =>
        data.listContactMessages(c.actor, c.query.get(OPERATOR_PAGING.cursorParam) ?? undefined),
    }),
    route({
      method: 'GET',
      path: API_PATHS.operatorSiteVisits,
      headers: NO_STORE,
      handle: (c) =>
        data.getSiteVisits(c.actor, c.query.get(SITE_VISITS_REPORT.daysParam) ?? undefined),
    }),
  ];
}
