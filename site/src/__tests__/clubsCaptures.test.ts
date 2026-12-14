// @vitest-environment jsdom
// The clubs page's captures and forms: four or more real captures with their own words, and the club
// form halfway down and at the bottom. Its words: clubsPage.test.ts.
import { SHOTS } from '../images';
import { clubsMain as main } from './pages';

describe('clubs page (launch order S4)', () => {
  it('shows four or more real captures, each with its own description', () => {
    const pictures = [...main.querySelectorAll('img')];
    expect(pictures.length).toBeGreaterThanOrEqual(4);
    const known = new Map(Object.values(SHOTS).map((s) => [s.dark, s.alt]));
    for (const img of pictures) expect(known.get(img.getAttribute('src')!)).toBe(img.alt);
    const alts = pictures.map((img) => img.alt);
    expect(new Set(alts).size).toBe(alts.length);
    for (const alt of alts) expect(alt.split(' ').length).toBeGreaterThanOrEqual(12);
    // The board, the stands, the roster and a harvest.
    for (const shot of [
      SHOTS.featureBoard,
      SHOTS.featureCheckIn,
      SHOTS.featureRoster,
      SHOTS.featureHarvests,
    ]) {
      expect(pictures.map((img) => img.getAttribute('src'))).toContain(shot.dark);
    }
    // The board loads first; the rest lazily.
    expect(pictures[0]!.getAttribute('src')).toBe(SHOTS.featureBoard.dark);
    expect(pictures[0]!.getAttribute('loading')).toBe('eager');
  });

  it('has the club form halfway down and again at the bottom', () => {
    const bands = [...main.children];
    const withForm = bands
      .map((band, i) => (band.querySelector('form[data-site-form="waitlist"]') ? i : -1))
      .filter((i) => i >= 0);
    expect(withForm).toHaveLength(2);
    const [middle, bottom] = withForm as [number, number];
    expect(middle / (bands.length - 1)).toBeGreaterThanOrEqual(0.25);
    expect(middle / (bands.length - 1)).toBeLessThanOrEqual(0.6);
    expect(bottom).toBe(bands.length - 1);
  });
});
