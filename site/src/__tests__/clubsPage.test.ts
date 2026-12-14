// @vitest-environment jsdom
// The clubs page (launch order S4): the price, before and after, the captures, the forms, and the
// club FAQ.
import { CLUB_PRICING, CLUBS_PER_USER_MAX } from '@huntclub/shared';
import { CLUB_FAQ, FAQ } from '../faq';
import { BEFORE_AFTER, ONE_PRICE_LINE } from '../pages/clubsCopy';
import { PAGE_PATHS } from '../routes';
import { bodyText, clubsMain as main, page, textOf } from './pages';

/** The words a visitor reads in main, the forms' fields and choices left out. */
const words = () => {
  const copy = main.cloneNode(true) as HTMLElement;
  for (const el of copy.querySelectorAll('form, [hidden]')) el.remove();
  return (copy.textContent ?? '').split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w));
};

describe('clubs page (launch order S4)', () => {
  it('says the price plainly, word for word, from the one pricing source', () => {
    expect(ONE_PRICE_LINE).toBe(
      `One price for the whole club: ${CLUB_PRICING.intervals.year.amount} a year. Members pay nothing.`,
    );
    expect(ONE_PRICE_LINE).toBe('One price for the whole club: $100 a year. Members pay nothing.');
    expect([...main.querySelectorAll('h2')].map((h) => h.textContent)).toContain(ONE_PRICE_LINE);
    expect(bodyText(page(PAGE_PATHS.clubs))).toContain(CLUB_PRICING.intervals.month.price);
  });

  it('names no competitor and compares no prices (that is for the /compare pages)', () => {
    expect(textOf(page(PAGE_PATHS.clubs))).not.toMatch(
      /cohunt|huntingclub\.app|hunt club app|onx|huntstand|spartan|basemap|garmin|\$24\.99|\$99/i,
    );
  });

  it('shows the before and after, word for word', () => {
    const items = [...main.querySelectorAll('dl > div')].map((d) => [
      d.querySelector('dt')!.textContent,
      d.querySelector('dd')!.textContent,
    ]);
    expect(items).toEqual(BEFORE_AFTER.map((b) => [b.label, b.text]));
    expect(
      BEFORE_AFTER.map((b) => `${b.label}: ${b.text[0]!.toLowerCase()}${b.text.slice(1)}`),
    ).toEqual([
      'Before: a paper sheet at the gate, a group text, and a headcount at dark.',
      'After: the board shows who is in which stand and who is overdue, even with no bars.',
    ]);
  });

  it('has 900 or more words of real copy', () => {
    expect(words().length).toBeGreaterThanOrEqual(900);
  });

  it('answers club questions from the one FAQ list', () => {
    for (const item of CLUB_FAQ) expect(FAQ).toContain(item);
    const text = bodyText(page(PAGE_PATHS.clubs));
    for (const item of CLUB_FAQ) expect(text).toContain(item.q);
    expect(text).toContain(`up to ${CLUBS_PER_USER_MAX} clubs`);
  });
});
