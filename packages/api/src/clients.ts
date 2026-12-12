/** Production clients, built once per container by the Lambda entry points in infra/. */
import {
  AdminDeleteUserCommand,
  AdminGetUserCommand,
  CognitoIdentityProviderClient,
  UserNotFoundException,
} from '@aws-sdk/client-cognito-identity-provider';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { PackFileStore, UserProfile } from '@huntclub/club-data';
import Stripe from 'stripe';
import { MAP_PACK_OBJECT, type MapPackBuild } from '@huntclub/shared';
import { fetchRangeReader, type RangeReader } from '@huntclub/pmtiles';
import { hostedArchiveUrl, OPENFREEMAP_TILEJSON } from '@huntclub/shared/tileHost';
import { stripeApi, type StripeApi } from './billing';
import { PACK_EXTRACT_IDS, PACK_EXTRACTS, type PackExtractId } from './mapPackBuilder';
import type { UserDirectory } from './clubApi';
import type { CompPlanInvoke } from './compPlans';
import type { ThinEvent } from './stripeWebhook';

/**
 * The club API's view of the user pool: AdminDeleteUser only (its IAM grant is that one action on
 * that pool). A local user's `sub` names them (Cognito accepts it as the username). `cognito` is
 * injectable for tests.
 */
export function cognitoUsers(
  userPoolId: string,
  cognito: Pick<CognitoIdentityProviderClient, 'send'> = new CognitoIdentityProviderClient({}),
): UserDirectory {
  return {
    async deleteUser(userId) {
      try {
        await cognito.send(
          new AdminDeleteUserCommand({ UserPoolId: userPoolId, Username: userId }),
        );
      } catch (error) {
        // Deleted already (the request sent again): done.
        if (!(error instanceof UserNotFoundException)) throw error;
      }
    },
  };
}

/**
 * An account as product events need it (club-data productEvents.ts): its email, read only to know
 * whether it is an internal test account and never kept, and when the user pool made it; null once
 * it is deleted. AdminGetUser only (the club API's grant), by the account's sub.
 */
export function cognitoProfiles(
  userPoolId: string,
  cognito: Pick<CognitoIdentityProviderClient, 'send'> = new CognitoIdentityProviderClient({}),
): (userId: string) => Promise<UserProfile | null> {
  return async (userId) => {
    try {
      const out = await cognito.send(
        new AdminGetUserCommand({ UserPoolId: userPoolId, Username: userId }),
      );
      const email = out.UserAttributes?.find((a) => a.Name === 'email')?.Value;
      const createdAt = (out.UserCreateDate ?? new Date()).toISOString();
      return email ? { email, createdAt } : { createdAt };
    } catch (error) {
      if (error instanceof UserNotFoundException) return null;
      throw error;
    }
  };
}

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

/**
 * Runs the comp-plans Lambda for an operator's grant and waits for its answer (a synchronous
 * invoke; compPlans.ts compPlanGranter reads it). A failure of the Lambda itself throws.
 */
export function compPlansInvoker(
  functionName: string,
): (payload: CompPlanInvoke) => Promise<unknown> {
  const lambda = new LambdaClient({});
  return async (payload) => {
    const out = await lambda.send(
      new InvokeCommand({
        FunctionName: functionName,
        InvocationType: 'RequestResponse',
        Payload: Buffer.from(JSON.stringify(payload)),
      }),
    );
    if (out.FunctionError) throw new Error(`comp-plans failed: ${out.FunctionError}`);
    return JSON.parse(Buffer.from(out.Payload ?? []).toString('utf8')) as unknown;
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

/** S3's limit on the keys of one DeleteObjects request. */
const DELETE_OBJECTS_MAX = 1000;

/**
 * Map pack files in the pack bucket, for club-data to remove with their pack, property or club
 * (club-data packFiles.ts builds and checks every prefix). `s3` is injectable for tests.
 */
export function mapPackFileStore(
  bucket: string,
  s3: Pick<S3Client, 'send'> = new S3Client({}),
): PackFileStore {
  return {
    async list(prefix) {
      const keys: string[] = [];
      let token: string | undefined;
      do {
        const page = await s3.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefix,
            ...(token ? { ContinuationToken: token } : {}),
          }),
        );
        for (const o of page.Contents ?? []) if (o.Key) keys.push(o.Key);
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      return keys;
    },
    async delete(keys) {
      for (let i = 0; i < keys.length; i += DELETE_OBJECTS_MAX) {
        const out = await s3.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: {
              Objects: keys.slice(i, i + DELETE_OBJECTS_MAX).map((Key) => ({ Key })),
              Quiet: true,
            },
          }),
        );
        // A partial failure (no exception): the delete is retried by deleting again.
        if (out.Errors && out.Errors.length > 0) {
          throw new Error(`could not delete ${out.Errors.length} map pack file(s)`);
        }
      }
    },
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
