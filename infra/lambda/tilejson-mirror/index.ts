// TileJSON mirror Lambda: run every hour by an EventBridge rule and once during each deploy that
// changes it, as a CloudFormation custom resource (tiles-stack.ts); never by a request. Copies
// OpenFreeMap's TileJSON to the tile bucket with its tiles on the tile host; the logic lives in
// @huntclub/api. Logs only the tile template (public), never anything else (not the event: a
// deploy's carries a signed URL).
import {
  answerCustomResource,
  isCustomResourceEvent,
  log,
  missingEnv,
  refreshTileJson,
  tileJsonUploader,
} from '@huntclub/api';
import { OPENFREEMAP_TILEJSON } from '@huntclub/shared/tileHost';
import { API_ENV } from '../../config/types';

const REQUIRED_ENV = [API_ENV.tileBucket, API_ENV.tileHost];

/** Time kept back from the Lambda's timeout to answer CloudFormation after a hung request. */
const ANSWER_MS = 5000;

const env = (name: string) => process.env[name] ?? '';

async function refresh(deadlineMs: number) {
  const missing = missingEnv(REQUIRED_ENV);
  if (missing.length > 0) throw new Error(`not configured: missing ${missing.join(', ')}`);
  const tiles = await refreshTileJson({
    fetch: (url) => fetch(url, { signal: AbortSignal.timeout(deadlineMs) }),
    putObject: tileJsonUploader(env(API_ENV.tileBucket)),
    host: env(API_ENV.tileHost),
  });
  log.info('vector tiles', { tiles });
  return { tiles };
}

export const handler = async (event: unknown, context: { getRemainingTimeInMillis(): number }) => {
  const deadlineMs = Math.max(context.getRemainingTimeInMillis() - ANSWER_MS, 1000);
  if (!isCustomResourceEvent(event)) return refresh(deadlineMs);
  const status = await answerCustomResource(event, {
    run: () => refresh(deadlineMs),
    physicalResourceId: OPENFREEMAP_TILEJSON.key,
    send: (url, body) => fetch(url, { method: 'PUT', headers: { 'content-type': '' }, body }),
  });
  log.info('deploy copy', { status });
  return { status };
};
