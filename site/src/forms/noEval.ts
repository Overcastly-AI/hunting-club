// First import of the forms script: zod validates without its eval-based fast path, which the
// site's Content-Security-Policy (script-src 'self', no 'unsafe-eval') would report.
import { validateWithoutEval } from '@huntclub/shared/schema-runtime';

validateWithoutEval();
