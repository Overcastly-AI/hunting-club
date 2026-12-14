// @vitest-environment jsdom
// The header menu script on the prerendered home page: the kit's Sheet on a native <dialog>,
// opened and closed, with ARIA in step and focus back on the toggle.
import '@huntclub/ui/testing/setup';
import { MENU_CLOSE_SELECTOR, MENU_SHEET_ID } from '../menu/menu';
import { MENU_MEDIA } from '../Header';
import { CLOSED, load, OPEN } from './menuPage';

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
});
