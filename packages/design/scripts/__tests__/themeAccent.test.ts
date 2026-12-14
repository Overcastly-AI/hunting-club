// Theme contrast for daylight and the accent: a cool white, never white on the accent fill, and
// the daylight accent's deeper edge.
import { contrastRatio, MIN_TEXT_CONTRAST, MIN_UI_CONTRAST } from '../../src/contrast';
import { themes } from '../../src/theme';
import { THEME_NAMES } from './helpers/theme';

describe('theme contrast (fails the build if any pair drops under its threshold)', () => {
  it('is not cream: daylight is a cool grey-green white', () => {
    const [r, g, b] = [1, 3, 5].map((i) =>
      parseInt(themes.light.colors.canvas.slice(i, i + 2), 16),
    );
    // Green leads; red never does (cream is red over green over blue).
    expect(g).toBeGreaterThan(r!);
    expect(g).toBeGreaterThanOrEqual(b!);
  });

  it('never puts white on the accent fill', () => {
    for (const theme of THEME_NAMES) {
      const c = themes[theme].colors;
      expect(contrastRatio('#FFFFFF', c.accent)).toBeLessThan(MIN_TEXT_CONTRAST);
      expect(c.onAccent).not.toBe('#FFFFFF');
    }
  });

  it('gives the daylight accent fill a deeper orange edge, because orange alone does not read on white', () => {
    const c = themes.light.colors;
    expect(contrastRatio(c.accent, c.plate)).toBeLessThan(MIN_UI_CONTRAST);
    expect(contrastRatio(c.accentBorder, c.plate)).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
    expect(c.accentBorder).not.toBe(c.text);
  });
});
