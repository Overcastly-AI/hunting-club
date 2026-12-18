// @vitest-environment jsdom
// The radio buying guide (launch order S5): its head, the callout, the five radios from radios.ts
// with labelled prices, the table that stacks on a phone, setup in three steps, its two beta forms
// (counted as "radios"), and the links, the sitemap entry and the home page's line that lead to it.
import '@huntclub/ui/testing/setup';
import { FORM_SOURCE_FIELD, FORM_SOURCES, SITE_FORM_PATHS } from '@huntclub/shared/siteForms';
import { WHICH_RADIO } from '../faq';
import { setUpForm } from '../forms/forms';
import { FOOTER_LINKS, RADIO_GUIDE } from '../links';
import { RADIOS } from '../pages/homeCopy';
import {
  approxPrice,
  HUNTER_RADIOS,
  PRICES_CHECKED,
  RADIO_MODELS,
  RADIO_PRICE_LINE,
  RADIO_REQUIREMENTS,
  RADIO_SETUP,
  RADIOS_H1,
  RADIOS_SECTIONS,
  RELAY_RADIO,
} from '../radios';
import { canonicalUrl, HOME_SECTIONS, PAGE_PATHS, ROUTES, sitemapXml } from '../routes';
import { RADIOS_SIGN_UPS } from '../signUps';
import { domOf, ENDPOINT } from './fixtures';
import { doneOf, fakeFetch, fill, load, tick } from './formPage';
import { bodyText, homeDoc, page, textOf } from './pages';

const html = page(PAGE_PATHS.radios);
const doc = domOf(html);
const main = doc.querySelector('main')!;
const sections = () => [...main.querySelectorAll(':scope > section')];

describe('the radio guide page (launch order S5)', () => {
  it('has the launch lead’s title, description and H1', () => {
    const route = ROUTES.find((r) => r.path === PAGE_PATHS.radios)!;
    expect(route.title).toBe('Best Meshtastic Radios for Hunting | Overcastly');
    expect(route.description).toBe(
      'Which Meshtastic GPS radio to buy for off-grid hunting: pocket cards, e-ink handhelds, waterproof nodes and high-ground relays, with real prices.',
    );
    expect(doc.title).toBe(route.title);
    expect(main.querySelector('h1')!.textContent).toBe(RADIOS_H1);
    expect(RADIOS_H1).toBe('Best Meshtastic radios for hunting');
  });

  it('shows its sections in order, each under its own h2', () => {
    expect(sections().map((s) => s.id)).toEqual(['', ...Object.values(RADIOS_SECTIONS)]);
    for (const section of sections().slice(1)) {
      expect(section.querySelector('h2'), section.id).not.toBeNull();
    }
  });

  it('opens with the core requirement: stock firmware, US 915 MHz and built-in GPS', () => {
    const needs = doc.getElementById(RADIOS_SECTIONS.needs)!;
    expect(needs.querySelector('h2')!.textContent).toBe(RADIO_REQUIREMENTS.title);
    expect([...needs.querySelectorAll('li')].map((li) => li.textContent)).toEqual(
      RADIO_REQUIREMENTS.items,
    );
    const text = needs.textContent;
    for (const words of ['Stock Meshtastic firmware', 'US 915 MHz', 'Built-in GPS', 'Heltec V3']) {
      expect(text).toContain(words);
    }
  });
});

describe('the radio guide’s radios', () => {
  it('lists the five radios, each with its price labelled and what it is best for', () => {
    expect(RADIO_MODELS).toHaveLength(5);
    expect(RADIO_MODELS.map((m) => m.name)).toEqual([
      'Seeed SenseCAP Card Tracker T1000-E',
      'LILYGO T-Echo',
      'RAKwireless WisMesh Pocket v3 (or v2)',
      'muzi works R1 Neo',
      'Club relay on high ground (optional)',
    ]);
    expect(PRICES_CHECKED).toBe('approx., checked Dec 2026');
    expect(RADIO_MODELS.map(approxPrice)).toEqual(['~$40', '~$70', '~$85–$90', '~$89', '~$73–$99']);
    for (const model of RADIO_MODELS) {
      const entry = doc.getElementById(model.id)!;
      expect(entry.querySelector('h3')!.textContent).toBe(model.name);
      expect(entry.textContent).toContain(approxPrice(model));
      expect(entry.textContent).toContain(`Prices ${PRICES_CHECKED}.`);
      expect(entry.textContent).toContain(model.bestFor);
      for (const spec of model.specs) expect(entry.textContent).toContain(spec);
    }
    for (const option of RELAY_RADIO.options) {
      expect(doc.getElementById(RELAY_RADIO.id)!.textContent).toContain(option.name);
    }
  });
});

describe('the radio guide’s stores and table', () => {
  it('names stores in plain text and links out to none', () => {
    for (const radio of HUNTER_RADIOS) {
      for (const seen of radio.seen) expect(textOf(html)).toContain(`${seen.store} ${seen.price}`);
    }
    const external = [...main.querySelectorAll('a')].filter((a) =>
      /^https?:/.test(a.getAttribute('href')!),
    );
    expect(external).toEqual([]);
  });

  it('compares the hunter radios in a named table that stacks on a phone', () => {
    const compare = doc.getElementById(RADIOS_SECTIONS.compare)!;
    const table = compare.querySelector('table')!;
    const name = doc.getElementById(table.getAttribute('aria-labelledby')!)!;
    expect(name.textContent).toBe('The hunter radios side by side');
    expect(table.getAttribute('class')).toContain('max-sm:block');
    expect(
      [...table.querySelectorAll('tbody th[scope="row"]')].map((th) => th.textContent),
    ).toEqual(HUNTER_RADIOS.map((r) => r.name));
    expect(compare.textContent).toContain(PRICES_CHECKED);
  });

  it('sets up in three steps, the app doing the radio’s setup, with no settings named', () => {
    const setup = doc.getElementById(RADIOS_SECTIONS.setup)!;
    expect([...setup.querySelectorAll('ol > li h3')].map((h) => h.textContent)).toEqual(
      RADIO_SETUP.map((s) => s.title),
    );
    expect(RADIO_SETUP).toHaveLength(3);
    expect(RADIO_SETUP[2].text).toMatch(/party or club automatically/);
    // Members never see channels, keys, presets or regions (CLAUDE.md).
    expect(bodyText(html)).not.toMatch(/\bchannels?\b|\bpresets?\b|\bregions?\b|\bkeys?\b/i);
  });
});

describe('the radio guide’s beta forms', () => {
  it('has two forms, halfway down and at the end, both counted for the page, and no footer form', () => {
    expect(FORM_SOURCES).toContain('radios');
    const forms = [...main.querySelectorAll<HTMLFormElement>('form[data-site-form]')];
    expect(forms.map((f) => f.getAttribute('aria-label'))).toEqual([
      RADIOS_SIGN_UPS.middle.label,
      RADIOS_SIGN_UPS.bottom.label,
    ]);
    for (const f of forms) {
      expect(f.querySelector<HTMLInputElement>(`input[name="${FORM_SOURCE_FIELD}"]`)!.value).toBe(
        'radios',
      );
    }
    expect(doc.querySelectorAll('form[data-site-form]')).toHaveLength(2);
    expect(doc.querySelector('footer form')).toBeNull();
    const at = (id: string) => sections().findIndex((s) => s.id === id);
    expect(at(RADIOS_SECTIONS.beta)).toBeGreaterThan(0);
    expect(at(RADIOS_SECTIONS.beta)).toBeLessThan(sections().length - 1);
    expect(at(RADIOS_SECTIONS.list)).toBe(sections().length - 1);
  });

  it('sends the halfway form with "Hunter" chosen and the page it came from', async () => {
    load(PAGE_PATHS.radios);
    const f = document.querySelector<HTMLFormElement>(
      `main form[aria-label="${RADIOS_SIGN_UPS.middle.label}"]`,
    )!;
    expect(f.querySelector<HTMLInputElement>('[name="role"]:checked')!.value).toBe('hunter');
    const { fetch, sent } = fakeFetch();
    fill(f, 'email', 'jo@example.com');
    tick(f, 'consent');
    await setUpForm(f, fetch)();
    expect(sent).toEqual([
      {
        url: `${ENDPOINT}${SITE_FORM_PATHS.waitlist}`,
        body: { email: 'jo@example.com', role: 'hunter', consent: true, source: 'radios' },
      },
    ]);
    expect(doneOf(f).hidden).toBe(false);
  });
});

describe('the way to the radio guide', () => {
  it('is in the footer and sitemap.xml', () => {
    expect(RADIO_GUIDE.href).toBe('/radios');
    expect(FOOTER_LINKS).toContainEqual(RADIO_GUIDE);
    expect(doc.querySelector(`footer a[href="${RADIO_GUIDE.href}"]`)!.textContent).toBe(
      RADIO_GUIDE.label,
    );
    expect(sitemapXml('2026-12-18')).toContain(`<loc>${canonicalUrl(PAGE_PATHS.radios)}</loc>`);
  });

  it('is where the home page’s "Which radio?" links go, and the home line reads its prices', () => {
    expect(WHICH_RADIO.href).toBe(PAGE_PATHS.radios);
    const links = [...homeDoc.querySelectorAll('main a')].filter(
      (a) => a.textContent === WHICH_RADIO.label,
    );
    expect(links.length).toBe(2);
    for (const a of links) expect(a.getAttribute('href')).toBe(PAGE_PATHS.radios);
    expect(homeDoc.querySelector('a[href^="/faq#which-radio"]')).toBeNull();
    expect(RADIOS.text).toBe(RADIO_PRICE_LINE);
    expect(RADIO_PRICE_LINE).toBe(
      'Works with stock Meshtastic GPS radios — from about $40 for a pocket card to about $85 for a waterproof handheld.',
    );
    expect(homeDoc.getElementById(HOME_SECTIONS.radios)!.textContent).toContain(RADIO_PRICE_LINE);
  });
});
