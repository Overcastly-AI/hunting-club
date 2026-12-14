// Theme contrast (the build fails if a pair drops under its threshold), the theme choice labels,
// component sizes and resolving a theme choice. The rest by feature: themeDirection, themeAccent,
// themeCss, themeType, themeSpacing, themeRedLight and themeRedLightMap.
import { colors } from '../../src/colors';
import { contrastRatio, MIN_DAYLIGHT_BODY_CONTRAST, MIN_TEXT_CONTRAST } from '../../src/contrast';
import { themeBootstrapJs } from '../../src/css';
import { STATUS_TONE_COLORS, STATUS_TONES } from '../../src/components';
import { sizes } from '../../src/sizes';
import {
  APP_THEME_PREFERENCES,
  DEFAULT_THEME_PREFERENCE,
  resolveTheme,
  DAYLIGHT_BODY_TOKENS,
  THEME_PREFERENCE_LABELS,
  THEME_PREFERENCES,
  SURFACES,
  themes,
} from '../../src/theme';
import { uiControl } from '../../src/ui';
import { PAIRS, THEME_NAMES } from './helpers/theme';

const HEX = /^#[0-9A-F]{6}$/i;

describe('theme contrast (fails the build if any pair drops under its threshold)', () => {
  it('checks every theme', () => {
    expect(THEME_NAMES).toEqual(['dark', 'light', 'red']);
    expect(PAIRS.length).toBeGreaterThan(100);
  });

  it.each(PAIRS)('%s: %s on %s at %s:1 or better', (theme, fg, bg, min) => {
    const { colors: c } = themes[theme];
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(min);
  });

  it.each(THEME_NAMES)('defines the same tokens in the %s theme as in dark', (name) => {
    expect(Object.keys(themes[name].colors).sort()).toEqual(Object.keys(themes.dark.colors).sort());
    expect(Object.keys(themes[name].effects).sort()).toEqual(
      Object.keys(themes.dark.effects).sort(),
    );
  });

  it.each(DAYLIGHT_BODY_TOKENS.flatMap((fg) => SURFACES.map((bg) => [fg, bg] as const)))(
    'keeps daylight %s at 7:1 or better on %s (glare)',
    (fg, bg) => {
      expect(MIN_DAYLIGHT_BODY_CONTRAST).toBe(7);
      const c = themes.light.colors;
      expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(MIN_DAYLIGHT_BODY_CONTRAST);
    },
  );

  it('keeps every theme a valid #RRGGBB set', () => {
    for (const theme of THEME_NAMES)
      for (const value of Object.values(themes[theme].colors)) expect(value).toMatch(HEX);
  });

  it('keeps the map tokens equal to their theme sources', () => {
    const dark = themes.dark.colors;
    expect(colors.surface).toBe(dark.plate);
    expect(colors.surfaceRaised).toBe(dark.raised);
    expect(colors.help).toBe(dark.warning);
    expect(colors.fresh).toBe(dark.fresh);
    expect(colors.alert).toBe(dark.alert);
  });
});

describe('theme choice labels', () => {
  it('names every choice plainly, each different', () => {
    expect(THEME_PREFERENCES.map((p) => THEME_PREFERENCE_LABELS[p])).toEqual([
      'System',
      'Dark',
      'Light',
    ]);
    expect(APP_THEME_PREFERENCES.map((p) => THEME_PREFERENCE_LABELS[p])).toEqual([
      'System',
      'Dark',
      'Light',
      'Red light',
    ]);
    expect(Object.keys(THEME_PREFERENCE_LABELS).sort()).toEqual([...APP_THEME_PREFERENCES].sort());
  });

  it('offers red light in the app only, never on the web', () => {
    expect(APP_THEME_PREFERENCES).toContain('red');
    expect(THEME_PREFERENCES).not.toContain('red');
    expect(themeBootstrapJs()).not.toContain('red');
  });
});

describe('component sizes and status tones', () => {
  it('keeps every button hit area at the 48 px tap minimum, whatever it draws', () => {
    // The kit's Button sizes (uiControl) draw under 48 and take taps over the 48 hit area.
    expect(uiControl.hit).toEqual({ desktop: sizes.minTapTarget, touch: sizes.minTapTarget });
    for (const name of [
      'controlSm',
      'control',
      'controlLg',
      'controlIcon',
      'controlIconSm',
    ] as const) {
      expect(uiControl[name].touch).toBeLessThanOrEqual(uiControl.hit.touch);
      expect(uiControl[name].desktop).toBeLessThanOrEqual(uiControl.hit.desktop);
    }
  });

  it.each(THEME_NAMES)('draws every status tone readably in the %s theme', (name) => {
    const c = themes[name].colors;
    for (const tone of STATUS_TONES) {
      const { foreground, background } = STATUS_TONE_COLORS[tone];
      expect(contrastRatio(c[foreground], c[background])).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    }
  });
});

describe('resolving a theme choice (the app and the web)', () => {
  it('follows the device for System: light when it asks for light, else dark', () => {
    expect(resolveTheme('system', 'light')).toBe('light');
    expect(resolveTheme('system', 'dark')).toBe('dark');
    // No answer from the device (or one we do not know): dark-first.
    expect(resolveTheme('system', null)).toBe('dark');
    expect(resolveTheme('system', undefined)).toBe('dark');
    expect(resolveTheme('system', 'unspecified')).toBe('dark');
  });

  it('keeps a forced theme whatever the device says', () => {
    expect(resolveTheme('dark', 'light')).toBe('dark');
    expect(resolveTheme('light', 'dark')).toBe('light');
    expect(resolveTheme('red', 'light')).toBe('red');
  });

  it('is System with nothing saved, so a light device opens light', () => {
    expect(resolveTheme(DEFAULT_THEME_PREFERENCE, 'light')).toBe('light');
  });
});
