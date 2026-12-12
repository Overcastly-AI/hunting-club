// The site build's modes and script entries, shared by vite.config.ts, the prerender and the
// bundle tests. Kept out of vite.config.ts so the prerender bundle never pulls in the build
// config (or its test-only coverage setup).

/** `vite build --mode client`: the browser scripts (the header menu's, the forms', the visit count's and /join's). */
export const CLIENT_MODE = 'client';
/** Entry of the /join page script; the prerender finds its built file in the manifest. */
export const JOIN_SCRIPT_ENTRY = 'src/join/main.ts';
/** Entry of the header menu's script, on every page. */
export const MENU_SCRIPT_ENTRY = 'src/menu/main.ts';
/** Entry of the site forms' script (the beta list and contact forms), on every page. */
export const FORMS_SCRIPT_ENTRY = 'src/forms/main.ts';
/** Entry of the visit count script (launch order B2), on every page and /join. */
export const PAGE_VIEW_SCRIPT_ENTRY = 'src/analytics/main.ts';
