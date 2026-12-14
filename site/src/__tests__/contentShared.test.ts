// @vitest-environment jsdom
// The shared lines, word for word: Privacy and Terms, no trial while club billing is not open, what a
// lapse keeps, and everything over the radio free.
import {
  CLUB_BILLING,
  CLUB_LAPSE,
  CLUB_PRICING,
  LEGAL_DOCS,
  effectiveLine,
  RADIO_IS_FREE,
} from '@huntclub/shared';
import { SHOTS } from '../images';
import { TILES } from '../pages/Home';
import { PERIODS } from '../plans';
import { domOf } from './fixtures';
import { PAGE_PATHS } from '../routes';
import { allPages, bodyText, page, textOf } from './pages';

describe('page content', () => {
  it('shows Privacy and Terms from the shared copy, under their version line, not as drafts', () => {
    for (const [path, doc] of [
      [PAGE_PATHS.privacy, LEGAL_DOCS.privacy],
      [PAGE_PATHS.terms, LEGAL_DOCS.terms],
    ] as const) {
      const dom = domOf(page(path));
      expect(dom.querySelector('h1')!.textContent).toBe(doc.title);
      expect(textOf(page(path))).toContain(effectiveLine(doc));
      expect(textOf(page(path))).not.toMatch(/Draft, pending/);
      const headings = [...dom.querySelectorAll('main h2')].map((h) => h.textContent);
      for (const section of doc.sections) expect(headings).toContain(section.heading);
    }
  });

  it('promises no trial while club billing is not open: one "not open yet" line instead', () => {
    expect(CLUB_BILLING.open).toBe(false);
    const promises = [CLUB_PRICING.terms, ...PERIODS.map((p) => CLUB_PRICING.intervals[p].trial)];
    for (const { name, html } of allPages) {
      for (const promise of promises) expect(textOf(html), name).not.toContain(promise);
    }
    for (const path of ['/', PAGE_PATHS.clubs, PAGE_PATHS.pricing]) {
      expect(bodyText(page(path))).toContain(CLUB_BILLING.notOpen);
    }
    const tile = TILES.find((t) => t.shot === SHOTS.admin)!;
    expect(tile.text).toBe(
      `Properties, zones, stands, the roster and invites. ${CLUB_BILLING.notOpen}`,
    );
  });

  it('says what a lapse keeps and freezes in the one shared words, on Clubs and Pricing', () => {
    for (const path of [PAGE_PATHS.clubs, PAGE_PATHS.pricing]) {
      expect(bodyText(page(path))).toContain(CLUB_LAPSE);
    }
  });

  it('says everything over the radio is free in the one shared line', () => {
    for (const path of [PAGE_PATHS.features, PAGE_PATHS.pricing, PAGE_PATHS.faq]) {
      expect(bodyText(page(path))).toContain(RADIO_IS_FREE);
    }
  });
});
