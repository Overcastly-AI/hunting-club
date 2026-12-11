// zod's core setting, shared by `zod` and `zod/mini`; imported alone so a small page script
// (the site's forms) does not bundle the whole of zod.
import { config } from 'zod/v4/core';

/**
 * Validates without zod's eval-based fast path, for a web page under the
 * Content-Security-Policy (no 'unsafe-eval'): zod's probe for eval support, though caught,
 * is reported as a CSP violation. Zod probes when a schema is built, so this must run
 * before any schema module loads: import it from `@huntclub/shared/schema-runtime` (which
 * loads no schemas) and call it from the page's first import.
 */
export function validateWithoutEval(): void {
  config({ jitless: true });
}
