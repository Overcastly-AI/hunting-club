// Where the site's scripts send (the builds' environment, like SITE_ORIGIN): the
// site-forms Function URL listed in CLOUD_ENVIRONMENTS, for the forms and the page-view count. An
// environment without one gets forms that say they are not open yet, and counts nothing.
import { BUILD_CLOUD } from '@huntclub/shared/cloud';

export const SITE_FORMS_URL = BUILD_CLOUD.siteFormsUrl ?? '';
