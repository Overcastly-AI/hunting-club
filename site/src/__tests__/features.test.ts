// @vitest-environment jsdom
// The features and FAQ pages: every feature group's anchor and words, each question over its answer.
import { SAFETY_NOTE } from '@huntclub/shared';
import { FAQ, FAQ_PREVIEW } from '../faq';
import { FEATURE_GROUPS } from '../features';
import { domOf } from './fixtures';
import { PAGE_PATHS } from '../routes';
import { page, textOf } from './pages';

describe('features and FAQ', () => {
  it('gives every feature group an anchor, words for Free and Club, and a real capture or none', () => {
    const features = domOf(page(PAGE_PATHS.features));
    const ids = FEATURE_GROUPS.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const group of FEATURE_GROUPS) {
      expect(group.free ?? group.club).toBeTruthy();
      const band = features.getElementById(group.id)!;
      const terms = [...band.querySelectorAll('dt')].map((dt) => dt.textContent);
      expect(terms).toEqual([
        ...(group.free ? ['Free'] : []),
        ...(group.club ? [group.free ? 'Club adds' : 'Club'] : []),
      ]);
      if (!group.shot) {
        expect(band.querySelector('img, [role="img"]')).toBeNull();
      } else {
        const img = band.querySelector('img')!;
        expect([img.getAttribute('src'), img.getAttribute('alt')]).toEqual([
          group.shot.dark,
          group.shot.alt,
        ]);
        expect(band.querySelector('source')!.getAttribute('srcset')).toBe(group.shot.daylight);
      }
    }
  });

  it('makes each /faq question a heading over its answer, never a heading inside a dt', () => {
    const main = domOf(page(PAGE_PATHS.faq)).querySelector('main')!;
    expect(main.querySelectorAll('dl, dt, dd')).toHaveLength(0);
    const items = [...main.querySelectorAll('section > h2')].map((h) => [
      h.textContent,
      h.nextElementSibling!.textContent,
    ]);
    expect(items).toEqual(FAQ.map((i) => [i.q, i.a]));
  });

  it('answers every question on /faq, the emergency one with the safety note word for word', () => {
    const faq = textOf(page(PAGE_PATHS.faq));
    for (const item of FAQ) {
      expect(faq).toContain(item.q);
      expect(faq).toContain(item.a);
    }
    expect(FAQ.find((i) => /emergency/.test(i.q))?.a).toContain(SAFETY_NOTE);
    const home = domOf(page('/'));
    const summaries = [...home.querySelectorAll('details > summary')].map((s) => s.textContent);
    expect(summaries).toEqual(FAQ_PREVIEW.map((item) => item.q));
    expect(home.querySelector(`main a[href="${PAGE_PATHS.faq}"]`)).not.toBeNull();
  });
});
