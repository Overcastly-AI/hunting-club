// @vitest-environment jsdom
// The home page below the hero (launch order S2): the ten sections in order, at least 900 words,
// each section's content from its one source, and sunrise and sunset only. The hero: home.test.ts.
import { APP_NAME, CLUB_BILLING, CLUB_PRICING } from '@huntclub/shared';
import { FAQ_PREVIEW, WHICH_RADIO } from '../faq';
import { SHOTS } from '../images';
import { BOARD_CAPTION, ONE_PRICE_LINE } from '../pages/clubsCopy';
import {
  COMPARE,
  FREE_FOR_HUNTERS,
  HOW_IT_WORKS,
  PRIVACY,
  PROBLEMS,
  RADIOS,
} from '../pages/homeCopy';
import { HOME_SECTIONS, PAGE_PATHS } from '../routes';
import { domOf } from './fixtures';
import { allPages, bodyText, homeDoc as doc, homeHtml as html, textOf } from './pages';

const main = doc.querySelector('main')!;
const section = (id: string) => doc.getElementById(id)!;
const headingsOf = (el: Element, level: string) =>
  [...el.querySelectorAll(level)].map((h) => h.textContent);

describe('home page sections', () => {
  it('draws all eleven sections in the order of launch order S2: the hero, then HOME_SECTIONS', () => {
    const sections = [...main.children];
    expect(sections.every((s) => s.tagName === 'SECTION')).toBe(true);
    expect(sections.map((s) => s.id)).toEqual(['', ...Object.values(HOME_SECTIONS)]);
    expect(sections).toHaveLength(11);
  });

  it('says at least 900 words in the page itself (not the state names in the form)', () => {
    const copy = main.cloneNode(true);
    for (const option of (copy as Element).querySelectorAll('option')) option.remove();
    expect(copy.textContent!.split(/\s+/).filter((w) => /\w/.test(w)).length).toBeGreaterThan(900);
  });
});

describe('home page: the problem, how it works, clubs and free', () => {
  it('names the problem in three lines, side by side on a wider screen', () => {
    const strip = section(HOME_SECTIONS.problems);
    expect(headingsOf(strip, 'h3')).toEqual([
      'No bars in the creek bottom',
      'A paper sheet at the gate',
      'A group text nobody reads after dark',
    ]);
    expect(textOf(strip.outerHTML)).toContain(PROBLEMS.items[0].text);
  });

  it('explains Meshtastic in two sentences over the three numbered steps', () => {
    const how = section(HOME_SECTIONS.howItWorks);
    expect(how.querySelector('h2 + p')!.textContent).toBe(HOW_IT_WORKS.lede);
    expect(HOW_IT_WORKS.lede.split('. ')).toHaveLength(2);
    expect([...how.querySelectorAll('ol > li h3')].map((h) => h.textContent)).toEqual([
      'Pair a radio',
      'Scan your party’s QR code',
      'Check in',
    ]);
  });

  it('shows clubs the board on the clubhouse wall, the one price and the way to /clubs', () => {
    const clubs = section(HOME_SECTIONS.clubs);
    expect(clubs.querySelector(`img[src="${SHOTS.featureBoard.dark}"]`)).not.toBeNull();
    expect(clubs.querySelector(`img[src="${SHOTS.admin.dark}"]`)).not.toBeNull();
    const text = bodyText(clubs.outerHTML);
    expect(text).toContain(ONE_PRICE_LINE);
    expect(ONE_PRICE_LINE).toBe(
      `One price for the whole club: ${CLUB_PRICING.intervals.year.amount} a year. Members pay nothing.`,
    );
    expect(text).toContain(BOARD_CAPTION);
    expect(clubs.querySelector(`a[href="${PAGE_PATHS.clubs}"]`)!.textContent).toBe(
      'See how clubs use it',
    );
  });

  it('says what is free: a party of three, no account, USGS maps offline, with two captures', () => {
    const free = section(HOME_SECTIONS.free);
    expect(headingsOf(free, 'h3')).toEqual(FREE_FOR_HUNTERS.rows.map((r) => r.title));
    expect(FREE_FOR_HUNTERS.rows.map((r) => r.title)).toEqual([
      'Up to 3 in a party',
      'No account',
      'Free USGS topo and aerial, offline',
    ]);
    expect([...free.querySelectorAll('figcaption')].map((f) => f.textContent)).toEqual(
      FREE_FOR_HUNTERS.shots.map((s) => s.text),
    );
  });
});

describe('home page: the comparison', () => {
  it('compares kinds of tool in a table named by its heading, never a competitor by name', () => {
    const why = section(HOME_SECTIONS.compare);
    const table = why.querySelector('table')!;
    const label = doc.getElementById(table.getAttribute('aria-labelledby')!)!;
    expect(label.textContent).toBe(`Why ${APP_NAME}`);
    expect(table.querySelector('caption')).toBeNull();
    expect([...table.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual([
      COMPARE.first,
      'Cell-only hunting apps',
      'Satellite messengers',
      APP_NAME,
    ]);
    expect(
      [...table.querySelectorAll('tbody th[scope="row"]')].map((th) => th.textContent),
    ).toEqual([
      'Works with no cell service',
      'Per-hunter radio or satellite fee',
      'Club stand board and overdue alerts',
      'Annual cost for a 15-member club',
    ]);
    // On a phone each value carries its column's name (the table stacks there).
    const cell = table.querySelector('tbody td')!;
    expect(cell.querySelector('span.sm\\:hidden')!.textContent).toBe(COMPARE.columns[0]);
    // Categories only: no product or company names (launch order S2, pending Legal).
    const values = COMPARE.groups.flatMap((g) => g.rows.flatMap((r) => r.values));
    for (const value of values) expect(value).not.toMatch(/\b[A-Z][a-z]+[A-Z]|®|™/);
  });
});

describe('home page: radios and privacy', () => {
  it('points to the radios and the question "Which radio?" on /faq', () => {
    const radios = section(HOME_SECTIONS.radios);
    expect(bodyText(radios.outerHTML)).toContain(RADIOS.text);
    expect(radios.querySelector(`a[href="${WHICH_RADIO.href}"]`)!.textContent).toBe('Which radio?');
    const faq = domOf(allPages.find((p) => p.name === PAGE_PATHS.faq)!.html);
    expect(faq.getElementById('which-radio')!.querySelector('h2')!.textContent).toBe(
      'Which radio?',
    );
  });

  it('says "no live location history" (Legal) on home, /faq and /privacy\'s description', () => {
    const privacy = section(HOME_SECTIONS.privacy);
    expect(headingsOf(privacy, 'h3')).toEqual(PRIVACY.rows.map((r) => r.title));
    expect(bodyText(privacy.outerHTML)).toContain('there is no live location history');
    expect(privacy.querySelector(`a[href="${PAGE_PATHS.privacy}"]`)).not.toBeNull();
    // The Privacy Policy's own body is Legal's versioned document, so only the site's words here.
    for (const { name, html: page } of allPages.filter((p) => p.name !== PAGE_PATHS.privacy)) {
      expect(textOf(page), name).not.toMatch(/\bno location history/i);
    }
    const privacyPage = allPages.find((p) => p.name === PAGE_PATHS.privacy)!.html;
    expect(
      domOf(privacyPage).querySelector('meta[name="description"]')!.getAttribute('content'),
    ).toContain('no live location history');
  });
});

describe('home page: questions, the beta list and what it never says', () => {
  it('previews the top six questions, with the way to all of them', () => {
    const questions = section(HOME_SECTIONS.questions);
    expect(FAQ_PREVIEW).toHaveLength(6);
    expect([...questions.querySelectorAll('summary')].map((s) => s.textContent)).toEqual(
      FAQ_PREVIEW.map((q) => q.q),
    );
    expect(questions.querySelector(`a[href="${PAGE_PATHS.faq}"]`)).not.toBeNull();
  });

  it('ends with the whole beta list form, so the footer has no second one', () => {
    const beta = section(HOME_SECTIONS.beta);
    expect(beta.querySelectorAll('form[data-site-form="waitlist"]')).toHaveLength(1);
    expect(beta.querySelector('input[type="email"]')).not.toBeNull();
    expect(doc.querySelector('footer form')).toBeNull();
    expect(bodyText(html)).toContain(CLUB_BILLING.notOpen);
  });

  it('leaves out "Who builds it" until the founder text is approved', () => {
    expect(bodyText(html)).not.toMatch(/who builds it/i);
  });

  it('says sunrise and sunset only: no legal or derived shooting times', () => {
    expect(bodyText(html)).not.toMatch(/first light|last light|legal hunting|shooting/i);
  });
});
