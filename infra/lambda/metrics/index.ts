// Metrics Lambda (product order item 6): EventBridge runs it daily; it writes the metrics snapshots
// of the last whole UTC day and its week to date into the shared table. The logic lives in
// @huntclub/api and club-data; it reads the internal-accounts list from SSM (cached per container).
// Sends nothing, and never logs an id, a userHash or an email.
import {
  clubDataForTable,
  createMetricsJob,
  internalAccountsFromParameter,
  missingEnv,
} from '@huntclub/api';
import { API_ENV, configParameterEnvVar } from '../../config/types';

const REQUIRED_ENV = [API_ENV.envName, API_ENV.tableName];

const run = createMetricsJob({
  data: clubDataForTable(process.env[API_ENV.tableName] ?? ''),
  internalAccounts: internalAccountsFromParameter(
    process.env[configParameterEnvVar('internalAccounts')] ?? '',
  ),
});

export const handler = async (event: unknown) => {
  const missing = missingEnv(REQUIRED_ENV);
  // Throwing fails the run, and EventBridge retries it.
  if (missing.length > 0) throw new Error(`not configured: missing ${missing.join(', ')}`);
  return run(event);
};
