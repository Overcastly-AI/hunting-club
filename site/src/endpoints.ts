// Where the site's scripts send (the site is served from dev so far, like SITE_ORIGIN): the
// site-forms Function URL listed in CLOUD_ENVIRONMENTS, for the forms and the page-view count. An
// environment without one gets forms that say they are not open yet, and counts nothing.
import { CLOUD_ENVIRONMENTS, type CloudEnvironment } from '@huntclub/shared/cloud';

export const SITE_FORMS_URL = (CLOUD_ENVIRONMENTS.dev as CloudEnvironment).siteFormsUrl ?? '';
