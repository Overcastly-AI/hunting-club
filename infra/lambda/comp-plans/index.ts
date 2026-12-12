// Comp-plans Lambda (product order item 9): an operator's complimentary plan grant, invoked by the
// club API (which may not write billing items), and EventBridge's hourly run that ends the grants
// whose last day has passed. The logic lives in @huntclub/api and club-data; it reads the operator
// list and the product events' settings from SSM once per container. Never logs ids or dates.
import { clubDataForTable, createCompPlans, missingEnv } from '@huntclub/api';
import { API_ENV, COMP_PLANS_SECRETS, secretParameterEnvVar } from '../../config/types';
import { clubDataSettings } from '../clubDataSettings';

const REQUIRED_ENV = [
  API_ENV.envName,
  API_ENV.tableName,
  ...COMP_PLANS_SECRETS.map(secretParameterEnvVar),
];

/** Built once per container: the operator allow-list and the events' settings are cached. */
const run = createCompPlans({
  data: clubDataForTable(process.env[API_ENV.tableName] ?? '', clubDataSettings()),
});

export const handler = async (event: unknown) => {
  const missing = missingEnv(REQUIRED_ENV);
  // Throwing fails the invoke (the club API answers internal) and EventBridge's run is retried.
  if (missing.length > 0) throw new Error(`not configured: missing ${missing.join(', ')}`);
  return run(event);
};
