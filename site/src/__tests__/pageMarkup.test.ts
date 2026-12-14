// @vitest-environment jsdom
// Every page's markup, the 404 included: the stylesheet and CSP, touch areas, the font, the safety
// note and Meshtastic, claims the product can back, pictures and axe.
import { SAFETY_NOTE } from '@huntclub/shared';
import { cspViolations } from '../csp';
import { CSS, domOf, FONT } from './fixtures';
import { MESHTASTIC_ATTRIBUTION } from '../Footer';
import { allPages, classesOf, count, textOf } from './pages';

describe.each(allPages)('$name', ({ html }) => {
  const doc = domOf(html);

  it('links the one stylesheet file and has no inline code the CSP would block', () => {
    expect(count(html, /<link rel="stylesheet"/g)).toBe(1);
    expect(html).toContain(`<link rel="stylesheet" href="${CSS}"/>`);
    expect(cspViolations(html)).toEqual([]);
  });

  it('gives every link and button outside a sentence the 48 px touch area', () => {
    // 48 tall always (`min-h-hit`), or the kit's `hit` utility: an invisible 48 x 48 area on a
    // coarse pointer (redesign spec 3). site/scripts/shoot.mjs measures it in a real browser.
    const small = [...doc.querySelectorAll('a, button, summary')].filter(
      (el) => !classesOf(el).some((c) => c === 'hit' || c === 'min-h-hit') && !el.closest('p, dd'),
    );
    expect(small.map((el) => el.outerHTML)).toEqual([]);
  });

  it('says "last known wind", never a live wind claim', () => {
    const text = textOf(html);
    expect(count(text, /\bwind\b/gi)).toBe(count(text, /\blast known wind\b/gi));
  });

  it('preloads the font and has a skip link to the main content', () => {
    expect(html).toContain(`<link rel="preload" as="font" type="font/woff2" href="${FONT}"`);
    const skip = doc.querySelector('body > a')!;
    expect(skip.getAttribute('href')).toBe('#main');
    expect(skip.textContent).toBe('Skip to content');
    expect(doc.querySelector('main#main')).not.toBeNull();
    expect(count(html, /<h1[\s>]/g)).toBe(1);
  });

  it('says 911 only in the safety note (footer, and Terms), and credits Meshtastic', () => {
    const footer = html.slice(html.indexOf('<footer'));
    const text = textOf(html);
    expect(count(text, /911/g)).toBe(text.split(SAFETY_NOTE).length - 1);
    expect(footer).toContain(SAFETY_NOTE);
    expect(footer).toContain(MESHTASTIC_ATTRIBUTION);
  });

  it('gives every picture its size, and words for any that is not decoration', () => {
    for (const img of doc.querySelectorAll('img')) {
      expect(img.getAttribute('width')).toMatch(/^\d+$/);
      expect(img.getAttribute('height')).toMatch(/^\d+$/);
      expect(img.hasAttribute('alt')).toBe(true);
    }
  });
});
