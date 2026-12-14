// Theme contrast for the map-first direction: every pair it checks, in both themes, and HUD text
// over the worst imagery. The rest of the contrast checks: theme.test.ts.
import { blendOver, contrastRatio, MIN_TEXT_CONTRAST } from '../../src/contrast';
import {
  HUD_ALPHA,
  HUD_TEXT_TOKENS,
  HUD_WORST_GROUND,
  SURFACES,
  themes,
  type ThemeColorToken,
} from '../../src/theme';
import { PAIRS, THEME_NAMES } from './helpers/theme';

describe('theme contrast (fails the build if any pair drops under its threshold)', () => {
  it('covers every pair the map-first direction checks, in both themes', () => {
    // docs/DESIGN.md: [foreground, background] by the direction's token names, mapped to ours.
    const direction: [ThemeColorToken, ThemeColorToken][] = [
      ...SURFACES.slice(0, 3).flatMap((bg) => [
        ['text', bg] as [ThemeColorToken, ThemeColorToken],
        ['textSecondary', bg] as [ThemeColorToken, ThemeColorToken],
      ]),
      ['plate', 'text'],
      ['accentText', 'canvas'],
      ['accentText', 'plate'],
      ['onAccent', 'accent'],
      ['warning', 'warningTint'],
      ['text', 'warningTint'],
      ['warning', 'plate'],
      ['onAlert', 'alert'],
      ['fresh', 'plate'],
      ['stale', 'plate'],
      ['wind', 'plate'],
      ['alert', 'plate'],
      ['borderControl', 'plate'],
      ['borderControl', 'raised'],
      ['borderControl', 'canvas'],
      ['accentBorder', 'plate'],
      ['accentBorder', 'canvas'],
    ];
    const checked = new Set(PAIRS.map(([, fg, bg]) => `${fg} on ${bg}`));
    for (const [fg, bg] of direction) expect(checked).toContain(`${fg} on ${bg}`);
  });

  it.each(THEME_NAMES)('keeps HUD text readable over the worst imagery in the %s theme', (name) => {
    const c = themes[name].colors;
    const hud = blendOver(c.plate, HUD_WORST_GROUND[name], HUD_ALPHA);
    for (const fg of HUD_TEXT_TOKENS)
      expect(contrastRatio(c[fg], hud)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    expect(themes[name].effects.hud.toLowerCase()).toBe(`${c.plate}eb`.toLowerCase());
  });
});
