// Set-up shared by the club API client tests. Not for production code.

import { createClubApiClient } from '../api/apiClient';
import { scriptedFetch } from '../__tests__/fakeFetch';

export const CLUB = '00000000-0000-4000-8000-000000000001';

export const ISO = '2026-11-26T00:00:00.000Z';

export const stand = {
  id: '00000000-0000-4000-8000-000000000002',
  clubId: CLUB,
  meshId: 1,
  name: 'Oak',
  type: 'ladder' as const,
  lat: 40,
  lon: -90,
  active: true,
  createdAt: ISO,
  updatedAt: ISO,
};

export function client(
  responses: { status: number; body?: unknown }[],
  token = 'tok',
  refresh?: () => Promise<boolean>,
) {
  const f = scriptedFetch(responses);
  return {
    ...f,
    api: createClubApiClient({
      baseUrl: 'https://api.test',
      fetch: f.fetch,
      accessToken: async () => token,
      ...(refresh ? { refresh } : {}),
    }),
  };
}
