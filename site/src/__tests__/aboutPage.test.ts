// @vitest-environment jsdom
// /about (launch order S6): its head, its sections in order, the funding facts from their one
// source, the founder block left out of the HTML with its content flag off (and drawn with it on),
// hello@overcastly.com as the only address, its one beta form (counted as "about"), and the footer
// link and sitemap entry that lead to it.
import '@huntclub/ui/testing/setup';
import { CLUB_PRICING, formatUsd, FREE_PARTY_MAX_MEMBERS } from '@huntclub/shared';
import { SUPPORT_EMAIL } from '@huntclub/shared/app';
import { FORM_SOURCE_FIELD, FORM_SOURCES, SITE_FORM_PATHS } from '@huntclub/shared/siteForms';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ABOUT_HEAD, ABOUT_SECTIONS, FOUNDER, FUNDING } from '../about';
import { CONTENT_FLAGS } from '../contentFlags';
import { NO_FOOTER_FORM } from '../Footer';
import { setUpForm } from '../forms/forms';
import { ABOUT, FOOTER_GROUPS, FOOTER_LINKS } from '../links';
import { About, SAFETY_ROWS } from '../pages/About';
import { BEFORE_AFTER } from '../pages/clubsCopy';
import { SAFETY_NOT_PAID } from '../pages/homeCopy';
import { LOCATION_SHARED, NO_ACCOUNT, NO_LIVE_LOCATION_HISTORY } from '../privacy';
import { canonicalUrl, PAGE_PATHS, ROUTES, sitemapXml } from '../routes';
import { ABOUT_SIGN_UP } from '../signUps';
import { domOf, ENDPOINT } from './fixtures';
import { doneOf, fakeFetch, fill, load, tick } from './formPage';
import { bodyText, page } from './pages';

const html = page(PAGE_PATHS.about);
const doc = domOf(html);
const main = doc.querySelector('main')!;
const sectionIds = (root: ParentNode) =>
  [...root.querySelectorAll(':scope > section')].map((s) => s.id);
const { founder, ...shownSections } = ABOUT_SECTIONS;

describe('the about page (launch order S6)', () => {
  it('has its title, description and H1', () => {
    const route = ROUTES.find((r) => r.path === PAGE_PATHS.about)!;
    expect(doc.title).toBe(route.title);
    expect(route.title.length).toBeLessThanOrEqual(60);
    expect(route.description.length).toBeLessThanOrEqual(155);
    expect(main.querySelector('h1')!.textContent).toBe(ABOUT_HEAD.h1);
    expect(ABOUT_HEAD.h1).toBe('Why Overcastly exists');
  });

  it('shows its sections in order, each under its own h2, the founder block left out', () => {
    expect(sectionIds(main)).toEqual(['', ...Object.values(shownSections)]);
    for (const id of Object.values(shownSections)) {
      expect(doc.getElementById(id)!.querySelector('h2'), id).not.toBeNull();
    }
  });

  it('says why it exists: off-grid safety and retiring the paper sign-in sheet', () => {
    expect(ABOUT_HEAD.lede).toMatch(/no bars.*paper sign-in sheet/);
    const safety = doc.getElementById(ABOUT_SECTIONS.safety)!;
    expect([...safety.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(
      SAFETY_ROWS.map((r) => r.title),
    );
    expect(safety.textContent).toContain('Ask for a Hand pings your party or club');
    expect(safety.textContent).toContain(LOCATION_SHARED);
    // As the Privacy Policy says: an open Ask for a Hand shares location with no check-in.
    expect(safety.textContent).toContain('Seen only while checked in or asking for a hand');
    const sheet = doc.getElementById(ABOUT_SECTIONS.sheet)!;
    expect(sheet.querySelector('h2')!.textContent).toBe('Retire the paper sign-in sheet.');
    for (const item of BEFORE_AFTER) expect(sheet.textContent).toContain(item.text);
    expect(sheet.querySelector(`a[href="${PAGE_PATHS.clubs}"]`)).not.toBeNull();
  });
});

describe('how it is paid for', () => {
  const funding = () => doc.getElementById(ABOUT_SECTIONS.funding)!;
  const lines = () =>
    [...funding().querySelectorAll('dl > div')].map((row) => ({
      title: row.querySelector('dt')!.textContent,
      figure: row.querySelector('dd')!.textContent,
    }));

  it('reads the club price and the party size from their one source', () => {
    const { amount } = CLUB_PRICING.intervals.year;
    expect(lines()).toEqual([
      { title: `Hunters and parties of up to ${FREE_PARTY_MAX_MEMBERS}`, figure: formatUsd(0) },
      { title: 'Each club, per year', figure: amount },
      { title: 'From ads', figure: formatUsd(0) },
      { title: 'From selling where you hunt', figure: formatUsd(0) },
    ]);
    expect(FUNDING.ledger.map((l) => l.figure)).toEqual(['$0', '$100', '$0', '$0']);
    expect(funding().textContent).toContain(`${amount} a year`);
    expect(funding().textContent).toContain(NO_ACCOUNT);
    expect(funding().textContent).toContain(SAFETY_NOT_PAID.text);
  });

  it('promises only what the Privacy Policy says: no ads, no selling data, no location history', () => {
    const text = bodyText(html);
    expect(text).toMatch(/no ads/i);
    expect(text).toMatch(/never sell your hunting spots/);
    expect(text).toContain(NO_LIVE_LOCATION_HISTORY);
    // Sunrise and sunset only; Ask for a Hand is never an emergency call (911 is the footer's only).
    expect(text).not.toMatch(/shooting|first light|last light|legal hunting/i);
    expect(main.textContent).not.toMatch(/911|emergenc|rescue|\bSOS\b/i);
  });
});

describe("the about page's founder block", () => {
  it('is off by default, and then none of its words are in the page', () => {
    expect(CONTENT_FLAGS.aboutFounder).toBe(false);
    expect(doc.getElementById(ABOUT_SECTIONS.founder)).toBeNull();
    expect(html).not.toContain(FOUNDER.title);
    expect(html).not.toContain(FOUNDER.text);
    expect(html).not.toMatch(/founder/i);
  });

  it('is drawn in its place, before "Write to us", with the flag on', () => {
    const on = domOf(renderToStaticMarkup(createElement(About, { founder: true })));
    expect(sectionIds(on.body)).toEqual(['', ...Object.values(ABOUT_SECTIONS)]);
    const block = on.getElementById(ABOUT_SECTIONS.founder)!;
    expect(block.querySelector('h2')!.textContent).toBe(FOUNDER.title);
    expect(block.textContent).toContain(FOUNDER.text);
    // A placeholder until approved: no address of its own.
    expect(block.textContent).not.toMatch(/@/);
  });
});

describe('writing to us', () => {
  it('gives hello@overcastly.com, and no other address anywhere on the page', () => {
    expect(SUPPORT_EMAIL).toBe('hello@overcastly.com');
    const write = doc.getElementById(ABOUT_SECTIONS.contact)!;
    expect(write.querySelector(`a[href="mailto:${SUPPORT_EMAIL}"]`)!.textContent).toBe(
      SUPPORT_EMAIL,
    );
    expect(write.querySelector(`a[href="${PAGE_PATHS.contact}"]`)).not.toBeNull();
    const addresses = new Set(html.match(/[\w.+-]+@[\w-]+\.[\w.]+/g));
    expect([...addresses]).toEqual([SUPPORT_EMAIL]);
  });
});

describe("the about page's beta form", () => {
  it('has one form, at the end, counted for the page, and no footer form', () => {
    expect(FORM_SOURCES).toContain('about');
    expect(NO_FOOTER_FORM).toContain(PAGE_PATHS.about);
    const forms = [...doc.querySelectorAll<HTMLFormElement>('form[data-site-form]')];
    expect(forms.map((f) => f.getAttribute('aria-label'))).toEqual([ABOUT_SIGN_UP.label]);
    expect(
      forms[0]!.querySelector<HTMLInputElement>(`input[name="${FORM_SOURCE_FIELD}"]`)!.value,
    ).toBe('about');
    expect(doc.querySelector('footer form')).toBeNull();
    expect(sectionIds(main).at(-1)).toBe(ABOUT_SECTIONS.beta);
    expect(doc.getElementById(ABOUT_SECTIONS.beta)!.contains(forms[0]!)).toBe(true);
  });

  it('sends the page it came from', async () => {
    load(PAGE_PATHS.about);
    const f = document.querySelector<HTMLFormElement>(
      `main form[aria-label="${ABOUT_SIGN_UP.label}"]`,
    )!;
    const { fetch, sent } = fakeFetch();
    fill(f, 'email', 'jo@example.com');
    tick(f, 'consent');
    await setUpForm(f, fetch)();
    expect(sent).toEqual([
      {
        url: `${ENDPOINT}${SITE_FORM_PATHS.waitlist}`,
        body: { email: 'jo@example.com', consent: true, source: 'about' },
      },
    ]);
    expect(doneOf(f).hidden).toBe(false);
  });
});

describe('the way to the about page', () => {
  it('is first in the footer’s Company group, and in sitemap.xml', () => {
    expect(ABOUT.href).toBe('/about');
    expect(FOOTER_GROUPS.find((g) => g.heading === 'Company')!.links[0]).toEqual(ABOUT);
    expect(FOOTER_LINKS).toContainEqual(ABOUT);
    expect(doc.querySelector(`footer a[href="${ABOUT.href}"]`)!.textContent).toBe(ABOUT.label);
    expect(sitemapXml('2026-12-18')).toContain(`<loc>${canonicalUrl(PAGE_PATHS.about)}</loc>`);
  });
});
