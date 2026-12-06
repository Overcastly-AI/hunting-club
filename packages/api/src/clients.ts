/** Production clients, built once per container by the Lambda entry points in infra/. */
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import Stripe from 'stripe';
import { MAP_PACK_OBJECT, type MapPackBuild } from '@huntclub/shared';
import { fetchRangeReader, type RangeReader } from '@huntclub/pmtiles';
import { hostedArchiveUrl, OPENFREEMAP_TILEJSON } from '@huntclub/shared/tileHost';
import { stripeApi, type StripeApi } from './billing';
import { PACK_EXTRACT_IDS, PACK_EXTRACTS, type PackExtractId } from './mapPackBuilder';
import type { ThinEvent } from './stripeWebhook';

/** Stripe pinned to the SDK's API version (2026-11-18.endive for stripe-node 23). */
export function connectStripe(apiKey: string): {
  api: StripeApi;
  /** Signature verification for thin events with this endpoint's signing secret. */
  verifier: (webhookSecret: string) => (payload: Buffer, signature: string) => ThinEvent;
} {
  const stripe = new Stripe(apiKey);
  return {
    api: stripeApi(stripe),
    verifier: (secret) => (payload, signature) =>
      stripe.parseEventNotification(payload, signature, secret),
  };
}

/** Starts the map-pack builder without waiting for it (async invoke). */
export function mapPackStarter(functionName: string): (build: MapPackBuild) => Promise<void> {
  const lambda = new LambdaClient({});
  return async (build) => {
    await lambda.send(
      new InvokeCommand({
        FunctionName: functionName,
        InvocationType: 'Event',
        Payload: Buffer.from(JSON.stringify(build)),
      }),
    );
  };
}

/** Writes a finished map pack archive (unique key: cached for a year at the edge). */
export function mapPackUploader(bucket: string): (key: string, body: Buffer) => Promise<void> {
  const s3 = new S3Client({});
  return async (key, body) => {
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: MAP_PACK_OBJECT.contentType,
        CacheControl: MAP_PACK_OBJECT.cacheControl,
      }),
    );
  };
}

/** Writes the tile host's TileJSON copy (cached at the edge for an hour). */
export function tileJsonUploader(bucket: string): (key: string, body: string) => Promise<void> {
  const s3 = new S3Client({});
  return async (key, body) => {
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: OPENFREEMAP_TILEJSON.contentType,
        CacheControl: OPENFREEMAP_TILEJSON.cacheControl,
      }),
    );
  };
}

/** Range reads of each hosted archive a club pack carries an extract of, on the tile host. */
export const hostedExtracts = (): Record<PackExtractId, RangeReader> =>
  Object.fromEntries(
    PACK_EXTRACT_IDS.map((id) => [
      id,
      fetchRangeReader(hostedArchiveUrl(PACK_EXTRACTS[id].archive)),
    ]),
  ) as Record<PackExtractId, RangeReader>;
