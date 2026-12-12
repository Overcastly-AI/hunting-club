// Site forms Lambda (Function URL, launch orders B1 and B2): the public site's beta list sign-up,
// contact form and visit counts (POST /pageview), stored in the shared club table. The handler lives in @huntclub/api. No
// secrets, no email sent; logs carry the route and the status only.
import {
  createSiteForms,
  type FunctionUrlEvent,
  lazyHandler,
  missingEnv,
  pageViewStoreForTable,
  siteFormFailure,
  siteFormStoreForTable,
} from '@huntclub/api';
import { promised } from '@huntclub/shared';
import { API_ENV } from '../../config/types';

const REQUIRED_ENV = [API_ENV.envName, API_ENV.tableName];

const run = lazyHandler(() =>
  promised(() =>
    createSiteForms({
      store: siteFormStoreForTable(process.env[API_ENV.tableName] ?? ''),
      pageViews: pageViewStoreForTable(process.env[API_ENV.tableName] ?? ''),
    }),
  ),
);

export const handler = async (event: FunctionUrlEvent) => {
  const missing = missingEnv(REQUIRED_ENV);
  if (missing.length > 0) {
    return siteFormFailure('not_configured', `missing ${missing.join(', ')}`);
  }
  return run(event);
};
