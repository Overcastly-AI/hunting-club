// The site-forms Lambda's check of a page view (POST /pageview, launch order B2): a page the site
// counts and, optionally, the host that linked to it and a shared link's source tag. Kept apart from ./siteAnalytics so the
// page-view script on every site page carries no schema library.
import * as z from 'zod/mini';
import { SHARE_REFS } from '../shareLinks';
import { COUNTED_PATHS, HOST_PATTERN, PAGE_VIEW_LIMITS } from './siteAnalytics';

/**
 * What the page-view script sends: the path, the linking site's host when there is one, and the
 * shared link's source tag when it is allow-listed (anything else is refused).
 */
export const PageViewSchema = z.object({
  path: z.enum(COUNTED_PATHS),
  ref: z.optional(z.string().check(z.maxLength(PAGE_VIEW_LIMITS.hostMax), z.regex(HOST_PATTERN))),
  share: z.optional(z.enum(SHARE_REFS)),
});
export type PageView = z.infer<typeof PageViewSchema>;
