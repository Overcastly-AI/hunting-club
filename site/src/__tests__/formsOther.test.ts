// @vitest-environment jsdom
// The other forms as the prerender draws them: the footer's short beta list form, the clubs page's
// two club forms (launch order S4) and the contact form.
import '@huntclub/ui/testing/setup';
import { SITE_FORM_COPY, SITE_FORM_PATHS } from '@huntclub/shared/siteForms';
import { ENDPOINT } from './fixtures';
import { formValues, setUpForm } from '../forms/forms';
import { SIGN_UP_FORMS } from '../signUps';
import { PAGE_PATHS } from '../routes';
import { doneOf, fakeFetch, field, fill, form, load, problemOf, tick } from './formPage';

describe("the footer's short beta list form", () => {
  it('is on other pages, with only the email and the box, and the same schema', async () => {
    // A page with no form of its own (/features and /pricing have one halfway down: formsSources).
    load(PAGE_PATHS.faq);
    const f = form('footer form[data-site-form="waitlist"]');
    expect(document.querySelectorAll('form[data-site-form="waitlist"]')).toHaveLength(1);
    expect(f.querySelector('[name="role"], [name="radio"], [name="state"]')).toBeNull();
    // Its ids differ from the download form's, so both could share a page.
    expect(field(f, 'email').id).toBe('waitlist-short-email');
    // Outlined: the page keeps its one orange button.
    expect(f.querySelector('button[type="submit"]')!.getAttribute('data-variant')).toBe('outline');
    const { fetch, sent } = fakeFetch();
    fill(f, 'email', ' Jo@Example.com ');
    tick(f, 'consent');
    await setUpForm(f, fetch)();
    expect(sent).toEqual([
      {
        url: `${ENDPOINT}${SITE_FORM_PATHS.waitlist}`,
        // As typed (an email field drops the spaces); the Lambda normalizes it again.
        body: { email: 'Jo@Example.com', consent: true },
      },
    ]);
    expect(doneOf(f).hidden).toBe(false);
  });
});

describe("the clubs page's two club forms (launch order S4)", () => {
  const forms = () => [
    ...document.querySelectorAll<HTMLFormElement>('main form[data-site-form="waitlist"]'),
  ];

  it('come with "Club admin or president" chosen, ids apart, and send it with the email', async () => {
    load(PAGE_PATHS.clubs);
    expect(forms().map((f) => f.getAttribute('aria-label'))).toEqual(
      Object.values(SIGN_UP_FORMS).map((place) => place.label),
    );
    // The page ends with its own form, so the footer has none.
    expect(document.querySelector('footer form')).toBeNull();
    const emails = forms().map((f) => field(f, 'email').id);
    expect(new Set(emails).size).toBe(emails.length);
    for (const f of forms()) {
      expect(f.querySelector<HTMLInputElement>('[name="role"]:checked')!.value).toBe('club_admin');
      const { fetch, sent } = fakeFetch();
      fill(f, 'email', 'president@example.com');
      tick(f, 'consent');
      await setUpForm(f, fetch)();
      expect(sent).toEqual([
        {
          url: `${ENDPOINT}${SITE_FORM_PATHS.waitlist}`,
          body: {
            email: 'president@example.com',
            role: 'club_admin',
            consent: true,
            source: 'clubs',
          },
        },
      ]);
      expect(doneOf(f).hidden).toBe(false);
    }
  });

  it('let a visitor change the preset answer', async () => {
    load(PAGE_PATHS.clubs);
    const f = forms()[0]!;
    tick(f, 'role', 'both');
    fill(f, 'email', 'jo@example.com');
    tick(f, 'consent');
    const { fetch, sent } = fakeFetch();
    await setUpForm(f, fetch)();
    expect(sent.map((r) => (r.body as { role?: string }).role)).toEqual(['both']);
  });
});

describe('the contact form', () => {
  it('asks for name, email and message, sends them to the contact path, and confirms', async () => {
    load(PAGE_PATHS.contact);
    const f = form('main form[data-site-form="contact"]');
    expect(formValues(f)).toEqual({});
    const { fetch, sent } = fakeFetch();
    const submit = setUpForm(f, fetch);
    await submit();
    expect(sent).toEqual([]);
    for (const name of ['name', 'email', 'message'] as const) {
      expect(problemOf(f, name).hidden).toBe(false);
    }
    fill(f, 'name', 'Sam');
    fill(f, 'email', 'sam@example.com');
    fill(f, 'message', 'When does the Android beta open?');
    await submit();
    expect(sent).toEqual([
      {
        url: `${ENDPOINT}${SITE_FORM_PATHS.contact}`,
        body: {
          name: 'Sam',
          email: 'sam@example.com',
          message: 'When does the Android beta open?',
        },
      },
    ]);
    expect(doneOf(f).textContent).toBe(SITE_FORM_COPY.contactDone);
    expect(doneOf(f).hidden).toBe(false);
  });
});
