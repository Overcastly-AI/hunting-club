// The dev-only kit page's hash route (Root.tsx serves it; the browser checks open it).
/** The UI primitives (packages/ui): /app/#/_kit/ui. */
export const UI_KIT_HASH = '#/_kit/ui';
/**
 * The admin over sample data, for screenshots, review and the end-to-end job tests
 * (/app/?demo=<scenario>, src/demo): kit builds only.
 */
export const DEMO_PARAM = 'demo';
/**
 * Where the demo keeps the calls its club service answered, in order, by the client's name for
 * each (`getSubscription`): `window[DEMO_CALL_LOG]`, for the request budget (job X04).
 */
export const DEMO_CALL_LOG = 'demoClubApiCalls';
