/**
 * The club API's route table, grouped by area (one file each). matchRoute takes the first
 * route whose path and method match, so the areas stay in this order.
 */
import type { ClubData } from '@huntclub/club-data';
import type { Route } from '../router';
import { accountRoutes } from './account';
import { billingRoutes } from './billing';
import { clubRoutes } from './clubs';
import type { Ctx } from './context';
import { harvestRoutes } from './harvests';
import { mapRoutes } from './map';
import { inviteRoutes, memberRoutes } from './members';
import { operatorRoutes } from './operator';
import { placeRoutes } from './places';
import { secretRoutes } from './secret';

export function routes(data: ClubData): Route<Ctx>[] {
  return [
    ...accountRoutes(data),
    ...clubRoutes(data),
    ...memberRoutes(data),
    ...inviteRoutes(data),
    ...placeRoutes(data),
    ...harvestRoutes(data),
    ...mapRoutes(data),
    ...secretRoutes(data),
    ...billingRoutes(data),
    ...operatorRoutes(data),
  ];
}
