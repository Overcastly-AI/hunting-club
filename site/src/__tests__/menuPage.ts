// The header menu on the prerendered home page, for the menu tests: the page loaded with the menu
// script running on a stand-in matchMedia, and the menu's two states.
import { MENU_SHEET_ID, MENU_TOGGLE_ATTR, setUpMenu } from '../menu/menu';
import { assets } from './fixtures';
import { renderPage } from '../render';

export const html = renderPage('/', assets);

/** A stand-in for matchMedia: `grow()` fires what a browser fires past the phone header. */
export function fakeMedia() {
  const target = new EventTarget();
  const queries: string[] = [];
  const media = (query: string) => {
    queries.push(query);
    return target as unknown as MediaQueryList;
  };
  const grow = () => target.dispatchEvent(Object.assign(new Event('change'), { matches: false }));
  return { media, grow, queries };
}

/** Loads the prerendered page and runs the menu script on it. */
export function load() {
  document.documentElement.innerHTML = html.replace(/^<!doctype html><html[^>]*>|<\/html>$/g, '');
  const { media, grow, queries } = fakeMedia();
  setUpMenu(document, media);
  const toggle = document.querySelector<HTMLButtonElement>(`[${MENU_TOGGLE_ATTR}]`)!;
  const sheet = document.getElementById(MENU_SHEET_ID) as HTMLDialogElement;
  const state = () => ({ expanded: toggle.getAttribute('aria-expanded'), open: sheet.open });
  return { toggle, sheet, state, grow, queries };
}

export const CLOSED = { expanded: 'false', open: false };

export const OPEN = { expanded: 'true', open: true };
