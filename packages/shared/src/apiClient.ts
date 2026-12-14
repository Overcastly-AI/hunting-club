// Typed client for the club API (packages/api). One client for the app and the web
// admin: paths come from API_PATHS, request bodies are checked and responses parsed
// with the same zod schemas the server uses.
import { createApiCall, type ClubApiClientOptions } from './clubApiCall';
import {
  accountRoutes,
  inviteRoutes,
  memberRoutes,
  propertyStandRoutes,
  zoneHarvestRoutes,
} from './clubApiRoutes';
import { billingRoutes, joinRoutes, mapRoutes, operatorRoutes } from './clubApiServiceRoutes';

export {
  ClubApiRequestError,
  isNetworkError,
  loadFailedMessage,
  requestFailedMessage,
} from './clubApiErrors';
export type { ClubApiClientOptions } from './clubApiCall';

export function createClubApiClient(options: ClubApiClientOptions) {
  const call = createApiCall(options);
  return {
    ...accountRoutes(call),
    ...memberRoutes(call),
    ...inviteRoutes(call),
    ...propertyStandRoutes(call),
    ...zoneHarvestRoutes(call),
    ...billingRoutes(call),
    ...mapRoutes(call),
    ...operatorRoutes(call),
    ...joinRoutes(call),
  };
}

export type ClubApiClient = ReturnType<typeof createClubApiClient>;
