// The site's visit count script (bundled by `vite build --mode client`, self-hosted, on every
// page and /join): one page view, sent as the page loads, or nothing. See ./pageView.ts.
import { SITE_FORMS_URL } from '../endpoints';
import { sendPageView } from './pageView';

sendPageView(window, SITE_FORMS_URL, (url, init) => fetch(url, init));
