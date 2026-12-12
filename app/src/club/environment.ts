/** Which club cloud environment this app talks to (ids from @huntclub/shared/cloud). */
import { BUILD_CLOUD, BUILD_ENVIRONMENT, type CloudEnvironment } from '@huntclub/shared';

/** The app talks to the builds' environment (dev until a production environment exists). */
export const ENVIRONMENT_NAME = BUILD_ENVIRONMENT;
export const ENVIRONMENT: CloudEnvironment = BUILD_CLOUD;
