import type { ClubData } from '@huntclub/club-data';
import {
  API_PATHS,
  type ClubSecret,
  type ClubSecretResponse,
  ClubSecretPutRequestSchema,
} from '@huntclub/shared';
import type { Route } from '../router';
import { type Ctx, route } from './context';

const secretJson = (s: ClubSecret): ClubSecretResponse => ({
  ...s,
  channelKey: Buffer.from(s.channelKey).toString('base64'),
});

/** Radio key (admins only; base64 in JSON). */
export function secretRoutes(data: ClubData): Route<Ctx>[] {
  return [
    route({
      method: 'GET',
      path: API_PATHS.secret,
      handle: async (c, p) => secretJson(await data.getClubSecret(c.actor, p.clubId)),
    }),
    route({
      method: 'PUT',
      path: API_PATHS.secret,
      body: ClubSecretPutRequestSchema,
      handle: async (c, p, { channelKey }) => {
        const key = Uint8Array.from(Buffer.from(channelKey, 'base64'));
        return secretJson(await data.setClubSecret(c.actor, p.clubId, key));
      },
    }),
  ];
}
