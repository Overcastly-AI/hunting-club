// @vitest-environment jsdom
// The beta list and contact forms as the prerender draws them (one WaitlistForm in two sizes, the
// ContactForm), driven by the forms script with a stand-in fetch: what is checked, what is sent,
// and what a visitor sees after.
import '@huntclub/ui/testing/setup';
import {
  HONEYPOT_FIELD,
  RADIO_ANSWERS,
  SITE_FORM_COPY,
  SITE_FORM_PROBLEMS,
  WAITLIST_ROLES,
  WAITLIST_STATES,
} from '@huntclub/shared/siteForms';
import { setUpForm } from '../forms/forms';
import { PAGE_PATHS } from '../routes';
import { doneOf, fakeFetch, field, fill, full, load, problemOf } from './formPage';

describe('the download page beta list form', () => {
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
});
