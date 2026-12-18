// @vitest-environment jsdom
// The home page's hero (launch order S2): the pitch over the USGS aerial, its two ways in, the
// line under them, and the app's map in a phone. Below the hero: homeSections.test.ts.

import { WHICH_RADIO } from '../faq';
import { HERO_AERIAL, SHOTS } from '../images';
import { CTAS, SEE_CLUBS } from '../links';
import { HERO } from '../pages/homeCopy';
import { HOME_SECTIONS, PAGE_PATHS } from '../routes';
import { homeDoc as doc } from './pages';

const hero = doc.querySelector('main > section')!;

describe('home page', () => {
  it('opens on the hero: the headline, the lede, its two ways in and the radio line', () => {
    expect(hero.querySelector('h1')!.textContent).toBe(
      'The hunting club app that works with no cell service',
    );
    expect(hero.querySelector('h1 + p')!.textContent).toBe(HERO.lede);
    expect(HERO.lede).toMatch(/^Your whole club on one live map: who is in which stand/);
    const aerial = hero.querySelector(`img[src="${HERO_AERIAL.webp}"]`)!;
    expect(aerial.getAttribute('alt')).toBe('');
    expect(hero.querySelector(`source[type="image/avif"]`)!.getAttribute('srcset')).toBe(
      HERO_AERIAL.avif,
    );
    const links = [...hero.querySelectorAll('a')];
    expect(
      links.map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('data-variant')]),
    ).toEqual([
      ['Join the iPhone beta', '/download#beta', 'default'],
      ['See how clubs use it', PAGE_PATHS.clubs, 'outline'],
      ['Which radio?', '/faq#which-radio', null],
    ]);
    expect([CTAS.beta.label, SEE_CLUBS.label, WHICH_RADIO.label]).toEqual(
      links.map((a) => a.textContent),
    );
    expect(links[2]!.parentElement!.textContent).toBe(
      'iPhone beta. Each hunter needs a Meshtastic radio with GPS. Which radio?',
    );
    // Orange once per view: the hero's call to action, and the beta list's button at the end.
    const main = doc.querySelector('main')!;
    const orange = [...main.querySelectorAll('[data-variant="default"]')];
    expect(orange.map((el) => el.closest('main > section')!.id)).toEqual(['', HOME_SECTIONS.beta]);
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
