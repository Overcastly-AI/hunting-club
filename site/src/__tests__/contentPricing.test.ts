// @vitest-environment jsdom
// Pricing words from the one source: the club price, trial and terms on Pricing and Clubs, and
// "Can I cancel?" answered with the refund terms.
import { CLUB_PRICING, REFUND_POLICY, whileClubBillingOpen } from '@huntclub/shared';
import { ONE_PRICE_LINE } from '../pages/clubsCopy';
import { clubPrice, PERIODS } from '../plans';
import { domOf } from './fixtures';
import { PAGE_PATHS } from '../routes';
import { CTAS } from '../links';
import { page, textOf } from './pages';

describe('page content', () => {
  it('shows the club price, trial and terms from CLUB_PRICING on Pricing and Clubs', () => {
    const pricing = textOf(page(PAGE_PATHS.pricing));
    for (const period of PERIODS) {
      const { amount, unit } = clubPrice(period);
      expect(pricing).toContain(`${amount} ${unit}`);
      expect(pricing).toContain(whileClubBillingOpen(CLUB_PRICING.intervals[period].trial));
    }
    expect(clubPrice('year')).toEqual({ amount: '$100', unit: 'per year, per club' });
    expect(pricing).toContain(CTAS.club.label);
    expect(pricing).toContain('$0');
    const clubs = textOf(page(PAGE_PATHS.clubs));
    expect(clubs).toContain(ONE_PRICE_LINE);
    expect(clubs).toContain(whileClubBillingOpen(CLUB_PRICING.terms));
    // The club's button is orange on Pricing and at the head of Clubs.
    for (const path of [PAGE_PATHS.pricing, PAGE_PATHS.clubs]) {
      const main = domOf(page(path)).querySelector('main')!;
      const starts = [...main.querySelectorAll(`a[href="${CTAS.club.href}"]`)];
      expect(starts.map((a) => a.textContent)).toContain(CTAS.club.label);
      expect(starts.some((a) => a.getAttribute('data-variant') === 'default')).toBe(true);
    }
    // On the home page's band (its orange is in the hero and header): the solid, never the
    // washed-out secondary. The price figure is 36 px in tabular figures (text-price).
    const home = domOf(page('/')).querySelector('main')!;
    const trial = [...home.querySelectorAll(`a[href="${CTAS.club.href}"]`)];
    expect(trial.length).toBeGreaterThan(0);
    for (const a of trial) expect(a.getAttribute('data-variant')).toBe('solid');
    const figures = [...home.querySelectorAll('p.text-price')];
    expect(figures.map((p) => p.firstChild?.textContent)).toContain(clubPrice('year').amount);
    for (const p of figures) expect(p.classList.contains('tabular-nums')).toBe(true);
  });

  it('answers Pricing\'s "Can I cancel?" with the refund terms and a Terms link (M4)', () => {
    const dom = domOf(page(PAGE_PATHS.pricing));
    const answer = [...dom.querySelectorAll('details')].find((d) =>
      d.querySelector('summary')!.textContent.startsWith('Can I cancel?'),
    )!;
    expect(answer.textContent).toContain(REFUND_POLICY);
    expect(answer.querySelector(`a[href="${PAGE_PATHS.terms}"]`)).not.toBeNull();
  });
});
