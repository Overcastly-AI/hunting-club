import type { ClubData } from '@huntclub/club-data';
import { API_PATHS, harvestCreateSchemaAt, harvestUpdateSchemaAt } from '@huntclub/shared';
import type { Route } from '../router';
import { collectionRoutes } from './collection';
import { type Ctx, nowOf } from './context';

/** Harvests (mesh ids are assigned by club-data). */
export function harvestRoutes(data: ClubData): Route<Ctx>[] {
  return collectionRoutes(
    { collection: API_PATHS.harvests, item: API_PATHS.harvest },
    {
      create: (c: Ctx) => harvestCreateSchemaAt(nowOf(c)),
      update: (c: Ctx) => harvestUpdateSchemaAt(nowOf(c)),
    },
    {
      list: data.listHarvests,
      create: data.createHarvest,
      update: data.updateHarvest,
      remove: data.deleteHarvest,
    },
  );
}
