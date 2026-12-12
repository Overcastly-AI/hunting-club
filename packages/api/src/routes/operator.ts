import { ClubDataError, type ClubData } from '@huntclub/club-data';
import {
  API_PATHS,
  CompPlanGrantSchema,
  type CompPlanList,
  OPERATOR_PAGING,
  SITE_VISITS_REPORT,
} from '@huntclub/shared';
import type { Route } from '../router';
import { type Ctx, route } from './context';

/** Answers no browser or proxy may keep. */
const NO_STORE = { 'cache-control': 'no-store' } as const;

/**
 * Operator (the product owner): their read-only views (messages, visits, metrics), and complimentary plans for pilot clubs.
 * club-data's authz decides (403 for anyone else); never cached anywhere, since the messages are
 * people's names, addresses and words.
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
    route({
      method: 'GET',
      path: API_PATHS.operatorMetrics,
      headers: NO_STORE,
      handle: (c) => data.getMetrics(c.actor),
    }),
    route({
      method: 'GET',
      path: API_PATHS.operatorCompPlans,
      headers: NO_STORE,
      handle: async (c): Promise<CompPlanList> => ({ plans: await data.listCompPlans(c.actor) }),
    }),
    route({
      method: 'POST',
      path: API_PATHS.operatorCompPlans,
      headers: NO_STORE,
      body: CompPlanGrantSchema,
      handle: async (c, _p, request) => {
        // Refused here (403) before the comp-plans Lambda is asked; it checks again.
        const operator = await data.authorizeCompGrant(c.actor);
        if (!c.deps.grantCompPlan) {
          throw new ClubDataError('not_configured', 'complimentary plans are not set up');
        }
        return c.deps.grantCompPlan(operator, request);
      },
    }),
  ];
}
