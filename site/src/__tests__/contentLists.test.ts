// @vitest-environment jsdom
// One source for each: the conditions line, the forms' Function URL, and what you need on Download,
// Pricing and the FAQ.
import { CLOUD_ENVIRONMENTS } from '@huntclub/shared/cloud';
import { FORM_ENDPOINT_ATTR, FORM_KIND_ATTR } from '../forms/forms';
import { SITE_FORMS_URL } from '../endpoints';
import { FAQ } from '../faq';
import { CONDITIONS, WHAT_YOU_NEED, WHAT_YOU_NEED_ROWS } from '../features';
import { domOf } from './fixtures';
import { PAGE_PATHS } from '../routes';
import { allPages, page, textOf } from './pages';

describe('page content', () => {
  it('words the conditions line one way everywhere: "last known wind"', () => {
    expect(CONDITIONS).toMatch(/^Last known wind/);
    expect(textOf(page(PAGE_PATHS.pricing))).toContain(CONDITIONS);
  });

  it('points every form at the dev site-forms Function URL', () => {
    expect(SITE_FORMS_URL).toBe(CLOUD_ENVIRONMENTS.dev.siteFormsUrl);
    expect(SITE_FORMS_URL).toMatch(/^https:\/\/[a-z0-9]+\.lambda-url\.us-east-1\.on\.aws$/);
    const forms = allPages.flatMap(({ html }) => [
      ...domOf(html).querySelectorAll(`form[${FORM_KIND_ATTR}]`),
    ]);
    expect(forms.length).toBeGreaterThan(0);
    for (const form of forms) expect(form.getAttribute(FORM_ENDPOINT_ATTR)).toBe(SITE_FORMS_URL);
  });

  it('lists what you need from the one list on Download and Pricing, and the FAQ says the same', () => {
    for (const path of [PAGE_PATHS.download, PAGE_PATHS.pricing]) {
      const main = domOf(page(path)).querySelector('main')!;
      const section = [...main.querySelectorAll('h2')].find(
        (h) => h.textContent === 'What you need',
      )!.parentElement!.parentElement!;
      const rows = [...section.querySelectorAll('li')].map((li) => [
        li.querySelector('h3')!.textContent,
        li.querySelector('p')!.textContent,
      ]);
      expect(rows, path).toEqual(WHAT_YOU_NEED_ROWS.map((r) => [r.title, r.text]));
    }
    const radioAnswers = FAQ.filter((i) => i.a.includes(WHAT_YOU_NEED.radio.text));
    expect(radioAnswers.map((i) => i.q)).toEqual(['Do I need a radio?']);
    expect(textOf(page(PAGE_PATHS.pricing))).toContain(`No. ${WHAT_YOU_NEED.radio.text}`);
  });
});
