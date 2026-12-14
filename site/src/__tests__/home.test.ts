// @vitest-environment jsdom
// The home page: the hero over the aerial, the app's map in a phone, the captures and the steps.

import { HERO_AERIAL, SHOTS } from '../images';

import { HERO_PROOF } from '../pages/Home';

import { CTAS } from '../links';

import { homeDoc as doc } from './pages';

const hero = doc.querySelector('main > section')!;

describe('home page', () => {
  it('opens on the hero: the pitch over the USGS aerial, its buttons and the three facts', () => {
    expect(hero.querySelector('h1')!.textContent).toBe(
      'See where everyone is hunting, with no cell service',
    );
    const aerial = hero.querySelector(`img[src="${HERO_AERIAL.webp}"]`)!;
    expect(aerial.getAttribute('alt')).toBe('');
    expect(hero.querySelector(`source[type="image/avif"]`)!.getAttribute('srcset')).toBe(
      HERO_AERIAL.avif,
    );
    const buttons = [...hero.querySelectorAll('a')];
    expect(buttons.map((a) => [a.textContent, a.getAttribute('data-variant')])).toEqual([
      [CTAS.beta.label, 'default'],
      ['Set up your club', 'outline'],
    ]);
    expect([...hero.querySelectorAll('li')].map((li) => li.textContent)).toEqual(
      HERO_PROOF.map((p) => p.text),
    );
    // The page's only orange button outside the header.
    const main = doc.querySelector('main')!;
    expect(main.querySelectorAll('[data-variant="default"]')).toHaveLength(1);
  });

  it("frames the real app's map at peek in a phone, loaded first, in the device's theme", () => {
    const img = hero.querySelector(`img[src="${SHOTS.heroApp.dark}"]`)!;
    expect(img.getAttribute('alt')).toBe(SHOTS.heroApp.alt);
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('fetchpriority')).toBe('high');
    const source = img.parentElement!.querySelector('source')!;
    expect(source.getAttribute('media')).toBe('(prefers-color-scheme: light)');
    expect(source.getAttribute('srcset')).toBe(SHOTS.heroApp.daylight);
    // Everything else waits until it is scrolled to.
    const lazy = [...doc.querySelectorAll('img')].filter((i) => !hero.contains(i));
    expect(lazy.every((i) => i.getAttribute('loading') === 'lazy')).toBe(true);
  });
});
