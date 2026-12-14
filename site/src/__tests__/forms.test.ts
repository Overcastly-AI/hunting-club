// @vitest-environment jsdom
// The beta list and contact forms as the prerender draws them (one WaitlistForm in two sizes, the
// ContactForm), driven by the forms script with a stand-in fetch: what is checked, what is sent,
// and what a visitor sees after.
import '@huntclub/ui/testing/setup';
import {
  HONEYPOT_FIELD,
  RADIO_ANSWERS,
  SITE_FORM_COPY,
  SITE_FORM_PATHS,
  SITE_FORM_PROBLEMS,
  WAITLIST_ROLES,
  WAITLIST_STATES,
} from '@huntclub/shared/siteForms';
import { assets } from './fixtures';
import {
  FORM_DONE_ATTR,
  FORM_ENDPOINT_ATTR,
  FORM_STATUS_ATTR,
  type FormFetch,
  formValues,
  presetBetaForm,
  setUpForm,
} from '../forms/forms';
import { SIGN_UP_FORMS } from '../clubs';
import { renderPage } from '../render';
import { PAGE_PATHS, SITE_ORIGIN, type SitePath } from '../routes';
import { CTAS } from '../links';

const ENDPOINT = 'https://forms.example.test';

/** Loads a prerendered page, with the forms pointed at ENDPOINT. */
function load(path: SitePath) {
  document.documentElement.innerHTML = renderPage(path, assets).replace(
    /^<!doctype html><html[^>]*>|<\/html>$/g,
    '',
  );
  for (const form of document.querySelectorAll('form')) {
    form.setAttribute(FORM_ENDPOINT_ATTR, ENDPOINT);
  }
}

/** A stand-in fetch answering `status` and `body`, recording each request. */
function fakeFetch(status = 200, body: unknown = { ok: true }) {
  const sent: { url: string; body: unknown }[] = [];
  const fetch: FormFetch = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body) as unknown });
    return { status, text: async () => JSON.stringify(body) };
  };
  return { fetch, sent };
}

const form = (selector: string) => document.querySelector<HTMLFormElement>(selector)!;
const field = <T extends HTMLElement = HTMLInputElement>(f: HTMLFormElement, name: string) =>
  f.querySelector<T>(`[name="${name}"]`)!;
const fill = (f: HTMLFormElement, name: string, value: string) => {
  field(f, name).value = value;
};
const tick = (f: HTMLFormElement, name: string, value?: string) => {
  const selector = value ? `[name="${name}"][value="${value}"]` : `[name="${name}"]`;
  f.querySelector<HTMLInputElement>(selector)!.checked = true;
};
const problemOf = (f: HTMLFormElement, name: string) =>
  f.querySelector<HTMLElement>(`[data-error-for="${name}"]`)!;
const statusOf = (f: HTMLFormElement) => f.querySelector(`[${FORM_STATUS_ATTR}]`)!.textContent;
const doneOf = (f: HTMLFormElement) => f.querySelector<HTMLElement>(`[${FORM_DONE_ATTR}]`)!;

describe('the download page beta list form', () => {
  const full = () => form('main form[data-site-form="waitlist"]');

  it('asks for the email, who you are, your radio, your state and the unticked box', () => {
    load(PAGE_PATHS.download);
    const f = full();
    const email = field(f, 'email');
    expect(email.type).toBe('email');
    expect(document.querySelector(`label[for="${email.id}"]`)!.textContent).toBe('Email');
    const legends = [...f.querySelectorAll('legend')].map((l) => l.textContent);
    expect(legends).toEqual(['I am a', 'Do you own a Meshtastic radio?']);
    const answers = (name: string) =>
      [...f.querySelectorAll<HTMLInputElement>(`[name="${name}"]`)].map((r) => r.value);
    expect(answers('role')).toEqual(Object.keys(WAITLIST_ROLES));
    expect(answers('radio')).toEqual(Object.keys(RADIO_ANSWERS));
    expect(f.textContent).toContain(WAITLIST_ROLES.club_admin);
    const states = [...field<HTMLSelectElement>(f, 'state').options].map((o) => o.value);
    expect(states).toEqual(['', ...Object.keys(WAITLIST_STATES)]);
    const consent = field(f, 'consent');
    expect(consent.type).toBe('checkbox');
    expect(consent.checked).toBe(false);
    expect(consent.closest('label')!.textContent).toBe(SITE_FORM_COPY.consent);
    // The honeypot: out of sight, out of the tab order and away from screen readers.
    const trap = field(f, HONEYPOT_FIELD);
    expect(trap.tabIndex).toBe(-1);
    expect(trap.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(doneOf(f).hidden).toBe(true);
    expect(doneOf(f).textContent).toBe(SITE_FORM_COPY.waitlistDone);
  });

  it('will not send until the box is ticked and the address is real, and says why', async () => {
    load(PAGE_PATHS.download);
    const f = full();
    const { fetch, sent } = fakeFetch();
    const submit = setUpForm(f, fetch);
    fill(f, 'email', 'jo@');
    await submit();
    expect(sent).toEqual([]);
    expect(problemOf(f, 'email').hidden).toBe(false);
    expect(problemOf(f, 'email').textContent).toBe(SITE_FORM_PROBLEMS.email);
    expect(problemOf(f, 'consent').textContent).toBe(SITE_FORM_PROBLEMS.consent);
    expect(field(f, 'email').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field(f, 'email'));
    expect(field(f, 'email').getAttribute('aria-describedby')).toBe(problemOf(f, 'email').id);
  });

  it('sends the answers as JSON to the beta list path, then says you are on the list', async () => {
    load(PAGE_PATHS.download);
    const f = full();
    const { fetch, sent } = fakeFetch();
    const submit = setUpForm(f, fetch);
    fill(f, 'email', 'jo@example.com');
    tick(f, 'role', 'both');
    tick(f, 'radio', 'not_yet');
    fill(f, 'state', 'GA');
    tick(f, 'consent');
    await submit();
    expect(sent).toEqual([
      {
        url: `${ENDPOINT}${SITE_FORM_PATHS.waitlist}`,
        body: {
          email: 'jo@example.com',
          role: 'both',
          radio: 'not_yet',
          state: 'GA',
          consent: true,
        },
      },
    ]);
    expect(f.querySelector<HTMLElement>('[data-form-fields]')!.hidden).toBe(true);
    expect(doneOf(f).hidden).toBe(false);
    expect(document.activeElement).toBe(doneOf(f));
    expect(problemOf(f, 'email').hidden).toBe(true);
  });

  it('shows the problems the Lambda names, and plain words for a limit or a failure', async () => {
    load(PAGE_PATHS.download);
    const f = full();
    fill(f, 'email', 'jo@example.com');
    tick(f, 'consent');
    const refused = fakeFetch(400, {
      error: { code: 'invalid', message: 'x', fields: { email: SITE_FORM_PROBLEMS.email } },
    });
    await setUpForm(f, refused.fetch)();
    expect(problemOf(f, 'email').textContent).toBe(SITE_FORM_PROBLEMS.email);
    expect(doneOf(f).hidden).toBe(true);
    // Words the form does not know are never shown: the form's own words for a refused field.
    const unknown = fakeFetch(400, {
      error: { code: 'invalid', message: 'x', fields: { email: 'ZodError: invalid_string at 0' } },
    });
    await setUpForm(f, unknown.fetch)();
    expect(problemOf(f, 'email').textContent).toBe(SITE_FORM_COPY.fieldRefused);

    await setUpForm(f, fakeFetch(429).fetch)();
    expect(statusOf(f)).toBe(SITE_FORM_COPY.rateLimited);
    await setUpForm(f, fakeFetch(500, 'oops').fetch)();
    expect(statusOf(f)).toBe(SITE_FORM_COPY.failed);
    await setUpForm(f, () => Promise.reject(new TypeError('offline')))();
    expect(statusOf(f)).toBe(SITE_FORM_COPY.failed);
    expect(f.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
  });

  it("says a refused field with no line on the form in the form's own words", async () => {
    load(PAGE_PATHS.download);
    const f = full();
    fill(f, 'email', 'jo@example.com');
    tick(f, 'consent');
    const refused = fakeFetch(400, {
      error: { code: 'invalid', message: 'x', fields: { nickname: SITE_FORM_PROBLEMS.name } },
    });
    await setUpForm(f, refused.fetch)();
    expect(statusOf(f)).toBe(SITE_FORM_COPY.fieldRefused);
    expect(doneOf(f).hidden).toBe(true);
    // Every refused field with a line: the lines say it, and the status line says nothing more.
    const shown = fakeFetch(400, {
      error: { code: 'invalid', message: 'x', fields: { email: SITE_FORM_PROBLEMS.email } },
    });
    await setUpForm(f, shown.fetch)();
    expect(statusOf(f)).toBe('');
  });

  it('says the form is not open yet when the Lambda is not configured (503 not_configured)', async () => {
    load(PAGE_PATHS.download);
    const f = full();
    fill(f, 'email', 'jo@example.com');
    tick(f, 'consent');
    // By status and code, whatever the body's words.
    const notConfigured = fakeFetch(503, {
      error: { code: 'not_configured', message: 'anything at all' },
    });
    await setUpForm(f, notConfigured.fetch)();
    expect(statusOf(f)).toBe(SITE_FORM_COPY.notOpen);
    // Another 503 is a failed send.
    await setUpForm(f, fakeFetch(503, { error: { code: 'internal', message: 'x' } }).fetch)();
    expect(statusOf(f)).toBe(SITE_FORM_COPY.failed);
  });

  it('says the form is not open yet when the Function URL is not deployed', async () => {
    load(PAGE_PATHS.download);
    const f = full();
    f.setAttribute(FORM_ENDPOINT_ATTR, '');
    const { fetch, sent } = fakeFetch();
    fill(f, 'email', 'jo@example.com');
    tick(f, 'consent');
    await setUpForm(f, fetch)();
    expect(sent).toEqual([]);
    expect(statusOf(f)).toBe(SITE_FORM_COPY.notOpen);
  });
});

describe("the footer's short beta list form", () => {
  it('is on other pages, with only the email and the box, and the same schema', async () => {
    load(PAGE_PATHS.features);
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
          body: { email: 'president@example.com', role: 'club_admin', consent: true },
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

describe('a beta link landing on the beta list (launch order S1)', () => {
  const full = () => form('#waitlist-full');
  const checkedRole = () =>
    full().querySelector<HTMLInputElement>('[name="role"]:checked')?.value ?? null;

  it('"Join the iPhone beta" lands in the email field (its id is the anchor) and answers nothing', () => {
    load(PAGE_PATHS.download);
    const anchor = new URL(CTAS.beta.href, SITE_ORIGIN).hash.slice(1);
    // The browser itself scrolls to the fragment's field and focuses it: no script needed.
    expect(document.getElementById(anchor)).toBe(field(full(), 'email'));
    expect(document.querySelector(`label[for="${anchor}"]`)?.textContent).toBe('Email');
    presetBetaForm(document, new URL(CTAS.beta.href, SITE_ORIGIN).href);
    expect(checkedRole()).toBeNull();
  });

  it('"Get club early access" also answers "I am a" with "Club admin or president"', () => {
    load(PAGE_PATHS.download);
    presetBetaForm(document, new URL(CTAS.club.href, SITE_ORIGIN).href);
    expect(checkedRole()).toBe('club_admin');
    expect(WAITLIST_ROLES.club_admin).toBe('Club admin or president');
  });

  it('does nothing without the anchor, and ignores answers the form does not have', () => {
    load(PAGE_PATHS.download);
    presetBetaForm(document, `${SITE_ORIGIN}${PAGE_PATHS.download}?role=club_admin`);
    expect(checkedRole()).toBeNull();
    presetBetaForm(document, `${SITE_ORIGIN}${PAGE_PATHS.download}?role="]x&radio=maybe#beta`);
    expect(checkedRole()).toBeNull();
    expect(full().querySelector('[name="radio"]:checked')).toBeNull();
    // On another page (only the footer's short form): nothing to answer or focus.
    load(PAGE_PATHS.pricing);
    expect(() => presetBetaForm(document, new URL(CTAS.club.href, SITE_ORIGIN).href)).not.toThrow();
  });
});
