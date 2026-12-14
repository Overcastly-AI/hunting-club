// @vitest-environment jsdom
// The header and its links on every page: where they point, the two calls to action, and the header
// from a phone to the desktop.

import { domOf } from './fixtures';

import { CTAS, NAV_LINKS, SIGN_IN } from '../links';

import { MENU_MEDIA } from '../Header';

import { MENU_SHEET_ID, MENU_TOGGLE_ATTR } from '../menu/menu';

import { classesOf, homeDoc as home, page } from './pages';

const header = home.querySelector('header')!;

describe('header and links', () => {
  it('show the nav, Sign in and the orange Join the iPhone beta in the header from the desktop width', () => {
    const nav = header.querySelector('nav[aria-label="Main"]')!;
    expect(classesOf(nav)).toEqual(expect.arrayContaining(['hidden', 'lg:flex']));
    for (const link of NAV_LINKS) {
      expect(nav.querySelector(`a[href="${link.href}"]`)?.textContent).toBe(link.label);
    }
    const signIn = header.querySelector(`a[href="${SIGN_IN.href}"]`)!;
    expect(signIn.getAttribute('data-variant')).toBe('ghost');
    const beta = header.querySelector(`a[href="${CTAS.beta.href}"]`)!;
    expect([beta.textContent, beta.getAttribute('data-variant')]).toEqual([
      CTAS.beta.label,
      'default',
    ]);
  });

  it('on a phone is the brand and one ghost menu button opening every link in a modal sheet', () => {
    const toggle = header.querySelector(`button[${MENU_TOGGLE_ATTR}]`)!;
    expect(toggle.getAttribute(MENU_TOGGLE_ATTR)).toBe(MENU_MEDIA);
    expect(toggle.getAttribute('data-variant')).toBe('ghost');
    expect(classesOf(toggle)).toContain('lg:hidden');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(MENU_SHEET_ID);
    // The sheet is the kit's <dialog>, closed until the script opens it, outside the header.
    const sheet = home.getElementById(MENU_SHEET_ID)!;
    expect(sheet.tagName).toBe('DIALOG');
    expect(sheet.hasAttribute('open')).toBe(false);
    expect(header.contains(sheet)).toBe(false);
    for (const link of [...NAV_LINKS, SIGN_IN, CTAS.beta]) {
      expect(sheet.querySelector(`a[href="${link.href}"]`)?.textContent).toBe(link.label);
    }
  });

  it('is one 56 px row, sticky, on the page colour at 85% with a blur and a hairline', () => {
    expect(classesOf(header)).toEqual(
      expect.arrayContaining(['sticky', 'top-0', 'h-14', 'border-b', 'bg-background/85']),
    );
  });

  it("marks the current page in the header's nav", () => {
    for (const link of NAV_LINKS) {
      const nav = domOf(page(link.href)).querySelector('nav[aria-label="Main"]')!;
      expect(nav.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe(link.href);
    }
    expect(header.querySelector('[aria-current]')).toBeNull();
  });
});
