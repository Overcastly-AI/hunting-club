/** Which club cloud environment this app talks to (ids from @huntclub/shared/cloud). */
import { CLOUD_ENVIRONMENTS, type CloudEnvironment, type WEB_DOMAINS } from '@huntclub/shared';

/** The app talks to dev until a production environment exists. */
export const ENVIRONMENT_NAME = 'dev' as const satisfies keyof typeof CLOUD_ENVIRONMENTS &
  keyof typeof WEB_DOMAINS;
export const ENVIRONMENT: CloudEnvironment = CLOUD_ENVIRONMENTS[ENVIRONMENT_NAME];
