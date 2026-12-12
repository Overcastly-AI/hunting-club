// Map-pack builder Lambda: invoked asynchronously by the club API (never on a schedule).
// Builds one club's PMTiles pack from USGS tiles, and its contour and public land extracts, and records it; the logic lives in
// @huntclub/api. Logs only ids and sizes, never tile bodies.
import {
  buildMapPack,
  clubDataForTable,
  hostedExtracts,
  log,
  mapPackFileStore,
  mapPackUploader,
  missingEnv,
  politeTileFetcher,
} from '@huntclub/api';
import { API_ENV } from '../../config/types';
import { clubDataSettings } from '../clubDataSettings';

const REQUIRED_ENV = [API_ENV.envName, API_ENV.tableName, API_ENV.mapPackBucket, API_ENV.webOrigin];

const env = (name: string) => process.env[name] ?? '';

/** Read once per container: map_pack_built's key and internal lists (product events). */
const settings = clubDataSettings();

/** Identifies the builder to USGS: product name and where to find us, no personal data. */
export const userAgent = (webOrigin: string) => `HuntClubMesh-MapPacks/1.0 (+${webOrigin})`;

export const handler = async (event: unknown) => {
  const missing = missingEnv(REQUIRED_ENV);
  // Throwing lets Lambda's async retry (and its failure record) see the problem.
  if (missing.length > 0) throw new Error(`not configured: missing ${missing.join(', ')}`);
  const pack = await buildMapPack(event, {
    // The store lets club-data remove what this build uploaded if its pack was deleted meanwhile.
    data: clubDataForTable(env(API_ENV.tableName), {
      packFiles: mapPackFileStore(env(API_ENV.mapPackBucket)),
      ...settings,
    }),
    fetchTile: politeTileFetcher({ fetch, userAgent: userAgent(env(API_ENV.webOrigin)) }),
    putObject: mapPackUploader(env(API_ENV.mapPackBucket)),
    // The pack's contours and public land, cut from the hosted archives on the tile host.
    extracts: hostedExtracts(),
    warn: (detail) => log.warn('map pack', { detail }),
  });
  // None: the pack was no longer building (deleted meanwhile; noted through warn).
  if (!pack) return { settled: false };
  log.info('map pack', { packId: pack.id, clubId: pack.clubId, status: pack.status });
  return { packId: pack.id };
};
