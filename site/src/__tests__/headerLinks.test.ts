// @vitest-environment jsdom
// The header's links: only registered pages, sections, the admin or the support email, and both calls
// to action to the beta list form. Their words: headerCtas.test.ts; the header: header.test.ts.
import { ADMIN_PATH, BETA_ANCHOR, DOWNLOAD_PATH, JOIN_BETA_LABEL } from '@huntclub/shared/app';
import { WAITLIST_ROLES } from '@huntclub/shared/siteForms';
import { domOf } from './fixtures';
import { ROUTES, SITE_ORIGIN } from '../routes';
import { CTAS, FOOTER_LINKS, NAV_LINKS, SIGN_IN, SUPPORT_EMAIL_LINK } from '../links';
import { page } from './pages';

describe('header and links', () => {
  it('point only at registered pages, sections that exist, the admin or the support email', () => {
    const allowed = new Set<string>([
      ...ROUTES.map((r) => r.path),
      ADMIN_PATH,
      SUPPORT_EMAIL_LINK.href,
    ]);
    for (const link of [...NAV_LINKS, SIGN_IN, ...FOOTER_LINKS]) {
      expect(allowed.has(link.href)).toBe(true);
    }
  });

  it('send both calls to action to the beta list form, the club one with "Club admin or president" (S1)', () => {
    expect(CTAS.beta).toEqual({ label: JOIN_BETA_LABEL, href: `${DOWNLOAD_PATH}#${BETA_ANCHOR}` });
    expect(CTAS.beta.label).toBe('Join the iPhone beta');
    expect(CTAS.club.label).toBe('Get club early access');
    const club = new URL(CTAS.club.href, SITE_ORIGIN);
    expect([club.pathname, club.hash]).toEqual([DOWNLOAD_PATH, `#${BETA_ANCHOR}`]);
    expect(WAITLIST_ROLES[club.searchParams.get('role') as keyof typeof WAITLIST_ROLES]).toBe(
      'Club admin or president',
    );
    // The anchor is the email field of the download page's whole beta list form.
    const email = domOf(page(DOWNLOAD_PATH)).getElementById(BETA_ANCHOR)!;
    expect(email.getAttribute('name')).toBe('email');
    const form = email.closest('form[data-site-form="waitlist"]')!;
    expect(form.querySelector('input[name="role"]')).not.toBeNull();
  });
});
