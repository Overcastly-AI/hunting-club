/** The font, stylesheet and script URLs every page test renders with. */
export const FONT = '/assets/Archivo-Latin-test.woff2';
export const CSS = '/assets/site-test.css';
export const FORWARD_SCRIPT = '/assets/forward-test.js';
/** The header menu's script, on every page. */
export const MENU_SCRIPT = '/assets/menu-test.js';
export const assets = {
  fontUrl: FONT,
  cssUrl: CSS,
  forwardScriptUrl: FORWARD_SCRIPT,
  menuScriptUrl: MENU_SCRIPT,
};

/** A prerendered page as a DOM (jsdom), for queries. */
export const domOf = (html: string) => new DOMParser().parseFromString(html, 'text/html');
