import type { ClubData } from '@huntclub/club-data';
import {
  API_PATHS,
  PropertyCreateSchema,
  PropertyUpdateSchema,
  StandCreateSchema,
  StandUpdateSchema,
  ZoneCreateSchema,
  ZoneUpdateSchema,
} from '@huntclub/shared';
import type { Route } from '../router';
import { collectionRoutes } from './collection';
import type { Ctx } from './context';

/** Places: properties, stands and zones (mesh ids are assigned by club-data). */
export function placeRoutes(data: ClubData): Route<Ctx>[] {
  return [
    ...collectionRoutes(
      { collection: API_PATHS.properties, item: API_PATHS.property },
      { create: PropertyCreateSchema, update: PropertyUpdateSchema },
      {
        list: data.listProperties,
        create: data.createProperty,
        update: data.updateProperty,
        remove: data.deleteProperty,
      },
    ),
    ...collectionRoutes(
      { collection: API_PATHS.stands, item: API_PATHS.stand },
      { create: StandCreateSchema, update: StandUpdateSchema },
      {
        list: data.listStands,
        create: data.createStand,
        update: data.updateStand,
        remove: data.deleteStand,
      },
    ),
    // Zones, also at their path from before zones (areas) for apps that still call it.
    ...[
      { collection: API_PATHS.zones, item: API_PATHS.zone },
      { collection: API_PATHS.oldAppZones, item: API_PATHS.oldAppZone },
    ].flatMap((paths) =>
      collectionRoutes(
        paths,
        { create: ZoneCreateSchema, update: ZoneUpdateSchema },
        {
          list: data.listZones,
          create: data.createZone,
          update: data.updateZone,
          remove: data.deleteZone,
        },
      ),
    ),
  ];
}
