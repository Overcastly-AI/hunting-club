/**
 * The site's two forms (launch order B1): the beta list sign-up (on /download, and short in the
 * footer) and the contact message. The pages are static (WaitlistForm.tsx and ContactForm.tsx
 * draw the markup); this self-hosted script (./main.ts, on every page) checks a form with the same
 * shared schema the site-forms Lambda uses, sends it as JSON to the Lambda's Function URL, and
 * shows what happened.
 * Nothing is sent anywhere else, and nothing is logged.
 */
import { BETA_ANCHOR } from '@huntclub/shared/app';
import {
  fieldProblems,
  SITE_FORM_COPY,
  SITE_FORM_ERRORS,
  SITE_FORM_PATHS,
  SITE_FORM_PROBLEMS,
  SITE_FORM_SCHEMAS,
  type SiteFormKind,
  type SiteFormResponse,
} from '@huntclub/shared/siteForms';

/** On a <form>: which form it is (a SiteFormKind). */
export const FORM_KIND_ATTR = 'data-site-form';
/** On a <form>: the site-forms Function URL (empty until it is deployed). */
export const FORM_ENDPOINT_ATTR = 'data-endpoint';
/** On a field's error line: the field it is for. */
export const FORM_ERROR_ATTR = 'data-error-for';
/** The wrapper of everything a person fills in (hidden once sent). */
export const FORM_FIELDS_ATTR = 'data-form-fields';
/** The line that says the form was sent (shown, and focused, once it is). */
export const FORM_DONE_ATTR = 'data-form-done';
/** The live line for sending and for a send that failed. */
export const FORM_STATUS_ATTR = 'data-form-status';

const isKind = (value: string | null): value is SiteFormKind =>
  value !== null && Object.prototype.hasOwnProperty.call(SITE_FORM_PATHS, value);

/** The part of fetch the forms use (the browser's fits). */
export type FormFetch = (
  url: string,
  init: { method: 'POST'; headers: Record<string, string>; body: string },
) => Promise<{ status: number; text(): Promise<string> }>;

/**
 * What the form holds, as the schema reads it: a ticked box is `true`, an unticked one is left
 * out, as is any empty field (the optional questions not answered).
 */
export function formValues(form: HTMLFormElement): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const el of Array.from(form.elements)) {
    const field = el as HTMLInputElement;
    if (!field.name || field.disabled) continue;
    if (field.type === 'checkbox') {
      if (field.checked) values[field.name] = true;
    } else if (field.type === 'radio') {
      if (field.checked) values[field.name] = field.value;
    } else if (field.type !== 'submit' && field.value !== '') {
      values[field.name] = field.value;
    }
  }
  return values;
}

/**
 * Shows each field's problem under it (or clears it), with aria-invalid in step. Returns whether
 * every problem had a line on the form to show it.
 */
function showProblems(form: HTMLFormElement, problems: Record<string, string>): boolean {
  const lines = Array.from(form.querySelectorAll<HTMLElement>(`[${FORM_ERROR_ATTR}]`));
  for (const line of lines) {
    const name = line.getAttribute(FORM_ERROR_ATTR)!;
    const problem = problems[name];
    line.textContent = problem ?? '';
    line.hidden = !problem;
    for (const field of Array.from(form.querySelectorAll<HTMLElement>(`[name="${name}"]`))) {
      if (problem) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
    }
  }
  // Focus the first field with a problem, so the person lands on it.
  const first = form.querySelector<HTMLElement>('[aria-invalid="true"]');
  first?.focus();
  // Compared, never put into a selector: the names are whatever the server answered.
  const shown = new Set(lines.map((line) => line.getAttribute(FORM_ERROR_ATTR)));
  return Object.keys(problems).every((name) => shown.has(name));
}

/** The form's own words for a problem (SITE_FORM_PROBLEMS). */
const KNOWN_PROBLEMS: readonly string[] = Object.values(SITE_FORM_PROBLEMS);

/**
 * The fields the Lambda refused, each with the form's own words for it: never the server's text,
 * which is shown only when it is one of SITE_FORM_PROBLEMS (the same rules, from the one module).
 */
const ownWords = (problems: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(problems).map(([field, words]) => [
      field,
      KNOWN_PROBLEMS.includes(words) ? words : SITE_FORM_COPY.fieldRefused,
    ]),
  );

/** Hides the form's fields and shows its thank-you, with the focus on it. */
function showDone(form: HTMLFormElement) {
  const fields = form.querySelector<HTMLElement>(`[${FORM_FIELDS_ATTR}]`);
  const done = form.querySelector<HTMLElement>(`[${FORM_DONE_ATTR}]`);
  if (fields) fields.hidden = true;
  if (done) {
    done.hidden = false;
    done.focus();
  }
}

/**
 * Shows the Lambda's answer: the thank-you, "too many tries", the fields it refused (in the
 * form's own words; a field with no line on the form gets the general "not accepted" line), that
 * the forms are not set up yet (503 not_configured, by status and code: never by the body's
 * words), or that the send failed. Throws when the answer is not JSON.
 */
async function showAnswer(
  form: HTMLFormElement,
  res: Awaited<ReturnType<FormFetch>>,
  say: (words: string) => void,
): Promise<void> {
  if (res.status === 200) {
    say('');
    return showDone(form);
  }
  if (res.status === SITE_FORM_ERRORS.rate_limited) return say(SITE_FORM_COPY.rateLimited);
  const answer = JSON.parse(await res.text()) as SiteFormResponse;
  const error = 'error' in answer ? answer.error : undefined;
  if (res.status === SITE_FORM_ERRORS.not_configured && error?.code === 'not_configured') {
    return say(SITE_FORM_COPY.notOpen);
  }
  if (res.status === SITE_FORM_ERRORS.invalid && error?.fields) {
    const allShown = showProblems(form, ownWords(error.fields));
    return say(allShown ? '' : SITE_FORM_COPY.fieldRefused);
  }
  say(SITE_FORM_COPY.failed);
}

/** Wires one form. Returns its submit handler (tests await it). */
export function setUpForm(form: HTMLFormElement, fetch: FormFetch): () => Promise<void> {
  const kind = form.getAttribute(FORM_KIND_ATTR);
  const status = form.querySelector<HTMLElement>(`[${FORM_STATUS_ATTR}]`);
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const say = (words: string) => {
    if (status) status.textContent = words;
  };

  const submit = async () => {
    if (!isKind(kind)) return;
    const values = formValues(form);
    const parsed = SITE_FORM_SCHEMAS[kind].safeParse(values);
    showProblems(form, parsed.success ? {} : fieldProblems(parsed.error));
    if (!parsed.success) return say('');

    const endpoint = form.getAttribute(FORM_ENDPOINT_ATTR);
    if (!endpoint) return say(SITE_FORM_COPY.notOpen);
    say(SITE_FORM_COPY.sending);
    if (button) button.disabled = true;
    try {
      const res = await fetch(`${endpoint}${SITE_FORM_PATHS[kind]}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // What the person typed, as typed: the Lambda checks and normalizes it again.
        body: JSON.stringify(values),
      });
      await showAnswer(form, res, say);
    } catch {
      say(SITE_FORM_COPY.failed);
    } finally {
      if (button) button.disabled = false;
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void submit();
  });
  return submit;
}

/**
 * Every "Join the iPhone beta" and "Get club early access" lands in the beta list's email field
 * (`#beta` on the download page: the browser scrolls there and puts the cursor in it). This
 * answers "I am a" when the link's query says (`?role=club_admin`). Reads the URL only.
 */
export function presetBetaForm(doc: Document, href: string): void {
  const url = new URL(href);
  if (url.hash !== `#${BETA_ANCHOR}`) return;
  const form = doc
    .getElementById(BETA_ANCHOR)
    ?.closest<HTMLFormElement>(`form[${FORM_KIND_ATTR}="waitlist"]`);
  if (!form) return;
  const radios = Array.from(form.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  for (const [name, value] of url.searchParams) {
    // Compared here, never put into a selector: the query is whatever the link says.
    const radio = radios.find((r) => r.name === name && r.value === value);
    if (radio) radio.checked = true;
  }
}

/** Wires every site form on the page. */
export function setUpForms(doc: Document, fetch: FormFetch): void {
  for (const form of Array.from(doc.querySelectorAll<HTMLFormElement>(`form[${FORM_KIND_ATTR}]`))) {
    setUpForm(form, fetch);
  }
}
