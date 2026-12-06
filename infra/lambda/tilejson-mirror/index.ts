// TileJSON mirror Lambda: run every hour by an EventBridge rule (tiles-stack.ts), never by a
// request. Copies OpenFreeMap's TileJSON to the tile bucket with its tiles on the tile host; the
// logic lives in @huntclub/api. Logs only the tile template (public), never anything else.
import { missingEnv, refreshTileJson, tileJsonUploader } from '@huntclub/api';
import { API_ENV } from '../../config/types';

const REQUIRED_ENV = [API_ENV.tileBucket, API_ENV.tileHost];

const env = (name: string) => process.env[name] ?? '';

export const handler = async () => {
  const missing = missingEnv(REQUIRED_ENV);
  if (missing.length > 0) throw new Error(`not configured: missing ${missing.join(', ')}`);
  const tiles = await refreshTileJson({
    fetch: (url) => fetch(url),
    putObject: tileJsonUploader(env(API_ENV.tileBucket)),
    host: env(API_ENV.tileHost),
  });
  console.log(`vector tiles: ${tiles}`);
  return { tiles };
};
