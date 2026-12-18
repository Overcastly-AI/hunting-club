// @vitest-environment jsdom
// The beta list forms by page (launch order S9): /features and /pricing have one halfway down,
// as /clubs does, no page shows more than two forms, and every form on a page in FORM_SOURCES
// sends that page's name in its hidden field (only there).
import '@huntclub/ui/testing/setup';
import {
  FORM_SOURCE_FIELD,
  FORM_SOURCES,
  SITE_FORM_PATHS,
  WAITLIST_ROLES,
} from '@huntclub/shared/siteForms';
import { footerFormSource, NO_FOOTER_FORM } from '../Footer';
import { setUpForm } from '../forms/forms';
import { PAGE_PATHS, ROUTES } from '../routes';
import { FEATURES_SIGN_UP, SIGN_UP_FORMS } from '../signUps';
import { allPages, page, pages } from './pages';
import { ENDPOINT, domOf } from './fixtures';
import { doneOf, fakeFetch, field, fill, load, tick } from './formPage';

const siteForms = (root: ParentNode) => [
  ...root.querySelectorAll<HTMLFormElement>('form[data-site-form]'),
];
const sourceOf = (f: HTMLFormElement) =>
  f.querySelector<HTMLInputElement>(`input[type="hidden"][name="${FORM_SOURCE_FIELD}"]`)?.value;

/** The page's own form (in main) and where its band sits among main's sections. */
function midPageForm(label: string) {
  const sections = [...document.querySelectorAll('main > section')];
  const f = document.querySelector<HTMLFormElement>(`main form[aria-label="${label}"]`)!;
  const at = sections.findIndex((s) => s.contains(f));
  return { f, at, last: sections.length - 1 };
}

describe('forms per page (launch order S9)', () => {
  it('no page shows more than two forms, and the footer has none where the page ends with one', () => {
    for (const { name, html } of allPages) {
      expect(siteForms(domOf(html)).length, name).toBeLessThanOrEqual(2);
    }
    for (const { route, html } of pages) {
      const footerForm = domOf(html).querySelector('footer form') !== null;
      expect(footerForm, route.path).toBe(!NO_FOOTER_FORM.includes(route.path));
    }
    for (const path of [PAGE_PATHS.clubs, PAGE_PATHS.features, PAGE_PATHS.pricing]) {
      expect(siteForms(domOf(page(path))), path).toHaveLength(2);
    }
  });

  it('every page in FORM_SOURCES is a page, and only their forms say where they were sent from', () => {
    const paths = ROUTES.map((r) => r.path);
    for (const source of FORM_SOURCES) expect(paths).toContain(PAGE_PATHS[source]);
    for (const { name, html } of allPages) {
      const source = FORM_SOURCES.find((s) => PAGE_PATHS[s] === name);
      for (const f of siteForms(domOf(html))) {
        const kind = f.getAttribute('data-site-form');
        expect(sourceOf(f), `${name} ${f.id}`).toBe(kind === 'waitlist' ? source : undefined);
      }
    }
    expect(footerFormSource(PAGE_PATHS.features)).toBe('features');
    expect(footerFormSource(PAGE_PATHS.faq)).toBeUndefined();
  });
});

describe('the features page hunter beta form', () => {
  it('sits halfway down with "Hunter" chosen, and sends the page with the answers', async () => {
    load(PAGE_PATHS.features);
    const { f, at, last } = midPageForm(FEATURES_SIGN_UP.label);
    // Not the head, not the last band: halfway down, the footer's short form after the page.
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(last);
    expect(document.querySelector('footer form[data-site-form="waitlist"]')).not.toBeNull();
    expect(field(f, 'role')).toBeTruthy();
    expect(f.querySelector<HTMLInputElement>('[name="role"]:checked')!.value).toBe('hunter');
    const { fetch, sent } = fakeFetch();
    fill(f, 'email', 'jo@example.com');
    tick(f, 'consent');
    await setUpForm(f, fetch)();
    expect(sent).toEqual([
      {
        url: `${ENDPOINT}${SITE_FORM_PATHS.waitlist}`,
        body: { email: 'jo@example.com', role: 'hunter', consent: true, source: 'features' },
      },
    ]);
    expect(doneOf(f).hidden).toBe(false);
  });
});

describe('the pricing page club early access form', () => {
  it(`sits halfway down with "${WAITLIST_ROLES.club_admin}" chosen, and sends the page`, async () => {
    load(PAGE_PATHS.pricing);
    const { f, at, last } = midPageForm(SIGN_UP_FORMS.middle.label);
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(last);
    expect(f.querySelector<HTMLInputElement>('[name="role"]:checked')!.value).toBe('club_admin');
    // The footer's short form counts for the page too.
    expect(sourceOf(document.querySelector<HTMLFormElement>('footer form')!)).toBe('pricing');
    const { fetch, sent } = fakeFetch();
    fill(f, 'email', 'president@example.com');
    tick(f, 'consent');
    await setUpForm(f, fetch)();
    expect(sent.map((r) => r.body)).toEqual([
      { email: 'president@example.com', role: 'club_admin', consent: true, source: 'pricing' },
    ]);
  });
});
