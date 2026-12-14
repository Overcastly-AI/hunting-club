/** The font, stylesheet and script URLs every page test renders with. */
export const FONT = '/assets/Archivo-Latin-test.woff2';
export const CSS = '/assets/site-test.css';
export const FORWARD_SCRIPT = '/assets/forward-test.js';
/** The header menu's script, on every page. */
export const MENU_SCRIPT = '/assets/menu-test.js';
/** The forms' script, on every page (the footer's beta list form). */
export const FORMS_SCRIPT = '/assets/forms-test.js';
/** The visit count's script, on every page and /join. */
export const PAGE_VIEW_SCRIPT = '/assets/pageview-test.js';
export const assets = {
  fontUrl: FONT,
  cssUrl: CSS,
  forwardScriptUrl: FORWARD_SCRIPT,
  menuScriptUrl: MENU_SCRIPT,
  formsScriptUrl: FORMS_SCRIPT,
  pageViewScriptUrl: PAGE_VIEW_SCRIPT,
};

/** A prerendered page as a DOM (jsdom), for queries. */
export const domOf = (html: string) => new DOMParser().parseFromString(html, 'text/html');

/** The site-forms Function URL the form and visit count tests send to. */
export const ENDPOINT = 'https://forms.example.test';

export const JOIN_SCRIPT = '/assets/join-test.js';
