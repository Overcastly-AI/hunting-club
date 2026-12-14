// @vitest-environment jsdom
// A beta link landing on the beta list (launch order S1): the email field and the preset answer the
// link's anchor asks for.
import '@huntclub/ui/testing/setup';
import { WAITLIST_ROLES } from '@huntclub/shared/siteForms';
import { presetBetaForm } from '../forms/forms';
import { PAGE_PATHS, SITE_ORIGIN } from '../routes';
import { CTAS } from '../links';
import { field, form, load } from './formPage';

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
