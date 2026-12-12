// Construct-building helpers for the Api stack (api-stack.ts): its environment variables, IAM
// grants and Function URLs. Each one adds exactly what the stack used to add inline.
import { Stack } from 'aws-cdk-lib';
import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import type * as s3 from 'aws-cdk-lib/aws-s3';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { httpsOrigin } from '@huntclub/shared/app';
import { MAP_PACKS_PREFIX } from '@huntclub/shared/maps';
import {
  API_ENV,
  type ConfigParameterKey,
  configParameterEnvVar,
  configParameterName,
  type SecretKey,
  secretParameterName,
  secretParameterEnvVar,
  type EnvConfig,
} from '../../config';
import type { NodeLambda } from '../constructs/node-lambda';

/** ARN of the externally owned club table, in the stack's (explicit) account and region. */
export function clubTableArn(stack: Stack, config: EnvConfig): string {
  return stack.formatArn({
    service: 'dynamodb',
    resource: 'table',
    resourceName: config.clubTableName,
  });
}

/** Env vars every API function gets: its environment's name and the club table's. */
export function tableEnvironment(
  config: EnvConfig,
  table: dynamodb.ITable,
): Record<string, string> {
  return {
    [API_ENV.envName]: config.name,
    [API_ENV.tableName]: table.tableName,
  };
}

/** Env vars carrying the plain settings' parameter NAMES (the values stay in SSM). */
export function configEnvironment(
  config: EnvConfig,
  keys: readonly ConfigParameterKey[],
): Record<string, string> {
  return Object.fromEntries(
    keys.map((key) => [configParameterEnvVar(key), configParameterName(config.name, key)]),
  );
}

/** Env vars carrying the secrets' parameter NAMES (never values). */
export function secretEnvironment(
  config: EnvConfig,
  keys: readonly SecretKey[],
): Record<string, string> {
  return Object.fromEntries(
    keys.map((key) => [secretParameterEnvVar(key), secretParameterName(config.name, key)]),
  );
}

/**
 * Lets a function list and delete map pack files, under packs/ only, as the builder writes them
 * (club-data packFiles.ts scopes each removal to one pack's or one club's prefix).
 */
export function grantPackFileRemoval(bucket: s3.IBucket, fn: lambda.IFunction): void {
  bucket.grantDelete(fn, `${MAP_PACKS_PREFIX}*`);
  fn.addToRolePolicy(
    new iam.PolicyStatement({
      actions: ['s3:ListBucket'],
      resources: [bucket.bucketArn],
      conditions: { StringLike: { 's3:prefix': [`${MAP_PACKS_PREFIX}*`] } },
    }),
  );
}

/**
 * Least privilege: the function reads exactly these SecureString parameters (created
 * outside CDK, so values never touch the repo), and decrypts them only through SSM,
 * only for those parameters (SSM puts the parameter ARN in the KMS encryption context).
 */
export function grantSecretReads(fn: NodeLambda, config: EnvConfig, keys: readonly SecretKey[]) {
  const stack = Stack.of(fn);
  const parameters = keys.map((key) =>
    ssm.StringParameter.fromSecureStringParameterAttributes(fn, `Secret-${key}`, {
      parameterName: secretParameterName(config.name, key),
    }),
  );
  for (const parameter of parameters) parameter.grantRead(fn.function);
  fn.function.addToRolePolicy(
    new iam.PolicyStatement({
      actions: ['kms:Decrypt'],
      resources: [stack.formatArn({ service: 'kms', resource: 'key', resourceName: '*' })],
      conditions: {
        StringEquals: {
          'kms:ViaService': `ssm.${stack.region}.amazonaws.com`,
          'kms:EncryptionContext:PARAMETER_ARN': parameters.map((p) => p.parameterArn),
        },
      },
    }),
  );
}

/**
 * Lets the function read exactly this plain parameter (ssm:GetParameter on its ARN only). It is
 * created outside CDK; no KMS grant, since a String or StringList is not encrypted.
 */
export function grantConfigRead(fn: NodeLambda, config: EnvConfig, key: ConfigParameterKey) {
  const stack = Stack.of(fn);
  fn.function.addToRolePolicy(
    new iam.PolicyStatement({
      actions: ['ssm:GetParameter'],
      resources: [
        stack.formatArn({
          service: 'ssm',
          resource: 'parameter',
          // The ARN carries the name without its leading slash.
          resourceName: configParameterName(config.name, key).slice(1),
        }),
      ],
    }),
  );
}

/**
 * Allows `actions` on the table only for items whose partition key matches `leadingKeys`: IAM
 * checks every item's partition key (dynamodb:LeadingKeys), for a Query and for each item of a
 * TransactWriteItems too. With `index`, on that index instead: a Query of it, whose partition
 * key is the index's.
 */
export function allowPartitions(
  fn: NodeLambda,
  table: dynamodb.ITable,
  actions: string[],
  leadingKeys: string[],
  index?: string,
): void {
  fn.function.addToRolePolicy(
    new iam.PolicyStatement({
      actions,
      resources: [index === undefined ? table.tableArn : `${table.tableArn}/index/${index}`],
      conditions: {
        'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': leadingKeys },
      },
    }),
  );
}

/** Denies `actions` on the table for any item whose partition key matches `leadingKeys`. */
export function denyPartitions(
  fn: NodeLambda,
  table: dynamodb.ITable,
  actions: string[],
  leadingKeys: string[],
): void {
  fn.function.addToRolePolicy(
    new iam.PolicyStatement({
      effect: iam.Effect.DENY,
      actions,
      resources: [table.tableArn],
      conditions: { 'ForAnyValue:StringLike': { 'dynamodb:LeadingKeys': leadingKeys } },
    }),
  );
}

/**
 * A public Function URL (no IAM auth: the handler checks each request) that browsers may call
 * from the site's own origin only.
 */
export function siteOriginFunctionUrl(
  fn: NodeLambda,
  config: EnvConfig,
  cors: { allowedMethods: lambda.HttpMethod[]; allowedHeaders: string[] },
): lambda.FunctionUrl {
  return fn.function.addFunctionUrl({
    authType: lambda.FunctionUrlAuthType.NONE,
    cors: { allowedOrigins: [httpsOrigin(config.domainName)], ...cors },
  });
}
