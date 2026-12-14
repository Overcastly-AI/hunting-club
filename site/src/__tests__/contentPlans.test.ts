// @vitest-environment jsdom
// The plans drawn once, the club period switched by radios that need no script (S3).
import { CLUB_PRICING } from '@huntclub/shared';
import {
  BILLING_PERIOD_LABEL,
  CLUB_TICKS,
  clubPrice,
  FREE_TICKS,
  periodName,
  PERIODS,
  SHOWN_WHILE_CHECKED,
} from '../plans';
import { domOf } from './fixtures';
import { HOME_SECTIONS, PAGE_PATHS } from '../routes';
import { CTAS } from '../links';
import { page, textOf } from './pages';

describe('page content', () => {
  it('draws the plans once and switches the club period with radios that need no script (S3)', () => {
    for (const [path, id] of [
      ['/', HOME_SECTIONS.pricing],
      [PAGE_PATHS.pricing, 'plans'],
    ] as const) {
      const doc = domOf(page(path));
      const section = doc.getElementById(id)!;
      expect(section.tagName).toBe('SECTION');
      // One Free card and one Club card in the HTML: no second copy for the other period.
      expect([...section.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([
        'Free',
        'Club',
      ]);
      expect(section.querySelectorAll(`a[href="${CTAS.club.href}"]`)).toHaveLength(1);
      // The period radios: one group, named, the default (Yearly, the owner's) checked.
      const group = section.querySelector('fieldset')!;
      expect(group.querySelector('legend')!.textContent).toBe(BILLING_PERIOD_LABEL);
      const radios = [...group.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
      expect(radios.map((r) => [r.name, r.value, r.checked])).toEqual(
        PERIODS.map((p) => [periodName(id), p, p === CLUB_PRICING.defaultInterval]),
      );
      expect(radios.map((r) => r.labels![0]!.textContent)).toEqual(
        PERIODS.map((p) => CLUB_PRICING.intervals[p].label),
      );
      // Each period's price shows only while its radio is checked.
      for (const period of PERIODS) {
        const price = [...section.querySelectorAll('p.text-price')].find(
          (p) => p.firstChild?.textContent === clubPrice(period).amount,
        )!;
        expect(price.parentElement!.className).toContain(SHOWN_WHILE_CHECKED[period]);
        expect(SHOWN_WHILE_CHECKED[period]).toContain(`[data-period=${period}]:checked`);
        expect(radios.find((r) => r.value === period)!.dataset.period).toBe(period);
      }
      expect(PERIODS[0]).toBe(CLUB_PRICING.defaultInterval);
    }
    // The home page's one orange button is the hero's: the plans' are outline and secondary.
    const home = domOf(page('/'));
    const plans = home.getElementById(HOME_SECTIONS.pricing)!;
    expect(plans.querySelector('[data-variant="default"]')).toBeNull();
    const text = textOf(plans.outerHTML);
    for (const tick of [...FREE_TICKS, ...CLUB_TICKS]) expect(text).toContain(tick);
  });
});
