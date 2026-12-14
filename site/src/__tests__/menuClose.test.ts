// @vitest-environment jsdom
// The header menu closing: on a tap on the scrim or a link, when the window grows past the phone
// header; and nothing on a page without the menu. Opening it: menu.test.ts.
import '@huntclub/ui/testing/setup';
import { setUpMenu } from '../menu/menu';
import { CLOSED, load, OPEN } from './menuPage';

describe('the header menu', () => {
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
