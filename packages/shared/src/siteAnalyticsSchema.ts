// The site-forms Lambda's check of a page view (POST /pageview, launch order B2): a page the site
// counts and, optionally, the host that linked to it. Kept apart from ./siteAnalytics so the
// page-view script on every site page carries no schema library.
import * as z from 'zod/mini';
import { COUNTED_PATHS, HOST_PATTERN, PAGE_VIEW_LIMITS } from './siteAnalytics';

/** What the page-view script sends: the path, and the linking site's host when there is one. */
export const PageViewSchema = z.object({
  path: z.enum(COUNTED_PATHS),
  ref: z.optional(z.string().check(z.maxLength(PAGE_VIEW_LIMITS.hostMax), z.regex(HOST_PATTERN))),
});
export type PageView = z.infer<typeof PageViewSchema>;
