// @vitest-environment jsdom
// The header menu script on the prerendered home page: the kit's Sheet on a native <dialog>,
// opened and closed, with ARIA in step and focus back on the toggle.
import '@huntclub/ui/testing/setup';
import { assets } from './fixtures';
import { MENU_CLOSE_SELECTOR, MENU_SHEET_ID, MENU_TOGGLE_ATTR, setUpMenu } from '../menu/menu';
import { renderPage } from '../render';
import { MENU_MEDIA } from '../Header';

const html = renderPage('/', assets);

/** A stand-in for matchMedia: `grow()` fires what a browser fires past the phone header. */
function fakeMedia() {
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
function load() {
  document.documentElement.innerHTML = html.replace(/^<!doctype html><html[^>]*>|<\/html>$/g, '');
  const { media, grow, queries } = fakeMedia();
  setUpMenu(document, media);
  const toggle = document.querySelector<HTMLButtonElement>(`[${MENU_TOGGLE_ATTR}]`)!;
  const sheet = document.getElementById(MENU_SHEET_ID) as HTMLDialogElement;
  const state = () => ({ expanded: toggle.getAttribute('aria-expanded'), open: sheet.open });
  return { toggle, sheet, state, grow, queries };
}

const CLOSED = { expanded: 'false', open: false };
const OPEN = { expanded: 'true', open: true };

describe('the header menu', () => {
  it('starts closed: a named button controlling a dialog that holds every link', () => {
    const { toggle, sheet, state, queries } = load();
    expect(state()).toEqual(CLOSED);
    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle.getAttribute('aria-controls')).toBe(MENU_SHEET_ID);
    expect(toggle.getAttribute('aria-haspopup')).toBe('dialog');
    expect(toggle.getAttribute('aria-label')).toBeTruthy();
    expect(sheet.tagName).toBe('DIALOG');
    expect(sheet.querySelectorAll('a').length).toBeGreaterThan(4);
    expect(sheet.querySelector(MENU_CLOSE_SELECTOR)).not.toBeNull();
    // It listens on the phone header's widths, the ones the header hides its links at.
    expect(queries).toEqual([MENU_MEDIA]);
  });

  it('opens on a tap, and its close button closes it, focus back on the toggle', () => {
    const { toggle, sheet, state } = load();
    toggle.click();
    expect(state()).toEqual(OPEN);
    sheet.querySelector<HTMLElement>(MENU_CLOSE_SELECTOR)!.click();
    expect(state()).toEqual(CLOSED);
    expect(document.activeElement).toBe(toggle);
  });

  it('closes on Escape', () => {
    const { toggle, sheet, state } = load();
    toggle.click();
    const escape = new Event('cancel', { cancelable: true });
    sheet.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(state()).toEqual(CLOSED);
    expect(document.activeElement).toBe(toggle);
  });

  it('closes on a tap on the scrim or a link, but not on a tap between links', () => {
    const { toggle, sheet, state } = load();
    toggle.click();
    sheet.querySelector('ul')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(state()).toEqual(OPEN);
    const link = sheet.querySelector('a')!;
    link.addEventListener('click', (e) => e.preventDefault());
    link.click();
    expect(state()).toEqual(CLOSED);
    toggle.click();
    sheet.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(state()).toEqual(CLOSED);
  });

  it('closes when the window grows past the phone header', () => {
    const { toggle, state, grow } = load();
    toggle.click();
    grow();
    expect(state()).toEqual(CLOSED);
  });

  it('does nothing on a page without the menu', () => {
    document.documentElement.innerHTML = '<body></body>';
    expect(setUpMenu(document)).toBeUndefined();
  });
});
