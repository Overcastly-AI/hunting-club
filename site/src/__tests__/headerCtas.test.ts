// @vitest-environment jsdom
// The calls to action on every page: "Join the iPhone beta" and "Get club early access", never the
// old false ones.
import { CLUB_PRICING } from '@huntclub/shared';
import { JOIN_BETA_LINK } from '../pages/Join';
import { domOf } from './fixtures';
import { JOIN_PAGE, PAGE_PATHS } from '../routes';
import { CTAS } from '../links';
import { allPages, page, textOf } from './pages';

describe('header and links', () => {
  it('say "Join the iPhone beta" and "Get club early access" on every page, never the old false ones', () => {
    for (const { name, html } of allPages) {
      const text = textOf(html);
      expect(text).not.toMatch(/Get the free app|Get the app\b/);
      // Club billing is in Stripe test mode: no page offers to start the trial (the admin's
      // Billing page does, once live billing opens).
      expect(text).not.toContain(CLUB_PRICING.cta);
      for (const a of domOf(html).querySelectorAll('a')) {
        // /join's own tells the beta list which kind of invite sent the visitor (B3: ?ref=invite).
        const beta =
          name === JOIN_PAGE.file && a.closest('main') ? JOIN_BETA_LINK.href : CTAS.beta.href;
        if (a.textContent === CTAS.beta.label) expect(a.getAttribute('href')).toBe(beta);
        if (a.textContent === CTAS.club.label) expect(a.getAttribute('href')).toBe(CTAS.club.href);
      }
    }
    const ctas = (path: string, cta: (typeof CTAS)[keyof typeof CTAS]) =>
      domOf(page(path)).querySelectorAll(`main a[href="${cta.href}"]`).length;
    for (const path of ['/', PAGE_PATHS.features, PAGE_PATHS.pricing]) {
      expect(ctas(path, CTAS.beta)).toBeGreaterThan(0);
    }
    for (const path of ['/', PAGE_PATHS.clubs, PAGE_PATHS.pricing]) {
      expect(ctas(path, CTAS.club)).toBeGreaterThan(0);
    }
  });
});
