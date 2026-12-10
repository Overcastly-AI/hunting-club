import { runInNewContext } from 'node:vm';
import { colors, imageryColor, imageryVeil, mapPictures } from '../../src/colors';
import {
  blendOver,
  contrastRatio,
  MIN_DAYLIGHT_BODY_CONTRAST,
  MIN_TEXT_CONTRAST,
  MIN_UI_CONTRAST,
} from '../../src/contrast';
import {
  baseCss,
  fontFallbackCss,
  PHONE_MEDIA,
  rootVariablesCss,
  textClasses,
  textRulesCss,
  themeBootstrapJs,
  themeCss,
  themeVariables,
} from '../../src/css';
import { STATUS_TONE_COLORS, STATUS_TONES } from '../../src/components';
import { radii, sizes, space, spacing } from '../../src/sizes';
import {
  APP_THEME_PREFERENCES,
  RED_LIGHT_IMAGERY,
  THEME_ATTRIBUTE,
  DEFAULT_THEME_PREFERENCE,
  resolveTheme,
  DAYLIGHT_BODY_TOKENS,
  HUD_ALPHA,
  HUD_TEXT_TOKENS,
  HUD_WORST_GROUND,
  THEME_CONTRAST_RULES,
  THEME_PREFERENCE_LABELS,
  THEME_PREFERENCES,
  THEME_STORAGE_KEY,
  SURFACES,
  themes,
  type ThemeColorToken,
  type ThemeName,
} from '../../src/theme';
import {
  fontAxisLimits,
  fontFallback,
  fontSize,
  fontWidth,
  textScale,
  webFontStack,
} from '../../src/type';
import { uiControl } from '../../src/ui';

const THEME_NAMES = Object.keys(themes) as ThemeName[];
const HEX = /^#[0-9A-F]{6}$/i;
const MIN = { text: MIN_TEXT_CONTRAST, ui: MIN_UI_CONTRAST } as const;

/** [theme, foreground, background, minimum] for every rule, in both themes. */
const PAIRS = THEME_NAMES.flatMap((theme) =>
  THEME_CONTRAST_RULES.flatMap((rule) =>
    rule.backgrounds.map((bg) => [theme, rule.foreground, bg, MIN[rule.kind]] as const),
  ),
);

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

  it.each(THEME_NAMES)('keeps HUD text readable over the worst imagery in the %s theme', (name) => {
    const c = themes[name].colors;
    const hud = blendOver(c.plate, HUD_WORST_GROUND[name], HUD_ALPHA);
    for (const fg of HUD_TEXT_TOKENS)
      expect(contrastRatio(c[fg], hud)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    expect(themes[name].effects.hud.toLowerCase()).toBe(`${c.plate}eb`.toLowerCase());
  });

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

describe('theme CSS', () => {
  const css = themeCss();

  it('declares every token of a theme as a --theme- variable', () => {
    const vars = themeVariables(themes.dark);
    expect(vars['--theme-plate']).toBe(themes.dark.colors.plate);
    expect(vars['--theme-text-secondary']).toBe(themes.dark.colors.textSecondary);
    expect(vars['--theme-shadow-lg']).toBe(themes.dark.effects.shadowLg);
    expect(vars['--theme-color-scheme']).toBe('dark');
    expect(Object.keys(vars)).toHaveLength(
      Object.keys(themes.dark.colors).length + Object.keys(themes.dark.effects).length + 1,
    );
  });

  it('puts dark on :root, light on data-theme="light" and on "system" when the device prefers light', () => {
    expect(css).toContain(
      `:root, [${THEME_ATTRIBUTE}="dark"] { --theme-canvas: ${themes.dark.colors.canvas};`,
    );
    expect(css).toContain(
      `@media (prefers-color-scheme: light) { :root:not([${THEME_ATTRIBUTE}="dark"]) { --theme-canvas: ${themes.light.colors.canvas};`,
    );
    expect(css).toContain(
      `[${THEME_ATTRIBUTE}="light"] { --theme-canvas: ${themes.light.colors.canvas};`,
    );
    // The forced light block comes after the dark one, so it wins at equal specificity.
    expect(css.indexOf(`[${THEME_ATTRIBUTE}="light"] {`)).toBeGreaterThan(css.indexOf(':root, '));
  });

  it('has no hard-coded colour outside the generated values', () => {
    const values = new Set(
      THEME_NAMES.flatMap((t) => Object.values(themes[t].colors).map((v) => v.toLowerCase())),
    );
    for (const hex of css.match(/#[0-9a-f]{6}/gi) ?? [])
      expect(values).toContain(hex.toLowerCase());
  });
});

describe('base stylesheet (club admin and public site)', () => {
  it('never lets the browser inflate text, and draws the page in the theme', () => {
    const css = baseCss('/font.woff2');
    expect(css).toContain(
      'html { color-scheme: var(--theme-color-scheme); -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }',
    );
    expect(css).toContain(
      'html, body { margin: 0; background: var(--theme-canvas); color: var(--theme-text); }',
    );
    expect(css).toContain("src: url('/font.woff2') format('woff2')");
    expect(css).toContain(rootVariablesCss());
    expect(css).toContain(themeCss());
  });

  it("stands Arial in for Archivo at Archivo's widths and ascent while its file loads", () => {
    const css = baseCss('/font.woff2');
    expect(css).toContain(fontFallbackCss());
    const faces = fontFallbackCss().split('@font-face').slice(1);
    expect(faces).toHaveLength(fontFallback.faces.length);
    // Local fonts only: nothing to fetch, so the first paint has it at once.
    for (const face of faces) {
      expect(face).toContain(`font-family: '${fontFallback.family}'`);
      expect(face).not.toContain('url(');
    }
    expect(faces[0]).toContain("src: local('Arial')");
    expect(faces[0]).toContain('font-weight: 100 599');
    expect(faces[0]).toContain('size-adjust: 98.4%');
    // Archivo's 0.878 ascent, scaled back by the size-adjust the browser applies to it.
    expect(faces[0]).toContain(`ascent-override: ${Math.round((0.878 / 0.984) * 10000) / 100}%`);
    expect(faces[1]).toContain("src: local('Arial Bold')");
    // The weights meet: every weight the design uses (450-800) finds a face.
    expect(fontFallback.faces[0].weight[1] + 1).toBe(fontFallback.faces[1].weight[0]);
    expect(webFontStack.startsWith(`'Archivo', '${fontFallback.family}', `)).toBe(true);
  });

  it('caps phone sheets at the full detent of the window', () => {
    expect(rootVariablesCss()).toContain('--map-chrome-sheet-max: 88dvh;');
  });
});

describe('theme bootstrap script', () => {
  /** Runs the script against a stand-in <html> and localStorage. */
  function run(stored: string | null | Error) {
    const attrs: Record<string, string> = {};
    const localStorage = {
      getItem: (key: string) => {
        if (stored instanceof Error) throw stored;
        return key === THEME_STORAGE_KEY ? stored : null;
      },
    };
    const document = {
      documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) },
    };
    runInNewContext(themeBootstrapJs(), { localStorage, document });
    return attrs[THEME_ATTRIBUTE];
  }

  it('forces the stored theme', () => {
    expect(run('dark')).toBe('dark');
    expect(run('light')).toBe('light');
  });

  it('leaves "system" to the device', () => {
    expect(THEME_PREFERENCES).toContain('system');
    expect(run('system')).toBeUndefined();
  });

  it('follows the device on a fresh browser, or with an unknown value (System, the default)', () => {
    expect(DEFAULT_THEME_PREFERENCE).toBe('system');
    expect(run(null)).toBeUndefined();
    expect(run('sepia')).toBeUndefined();
  });

  it('survives blocked storage, on the default', () => {
    expect(run(new Error('SecurityError'))).toBeUndefined();
  });

  it('stays tiny', () => {
    expect(themeBootstrapJs().length).toBeLessThan(300);
  });
});

describe('type, spacing, radii and motion', () => {
  it('keeps every text style at 14 px or more, except map text at 13 px', () => {
    for (const [name, entry] of Object.entries(textScale)) {
      const min = ['mapLabel', 'markerDetail'].includes(name) ? fontSize.mapLabelMin : 14;
      expect(entry.size).toBeGreaterThanOrEqual(min);
      if ('compact' in entry) expect(entry.compact.size).toBeGreaterThanOrEqual(min);
    }
  });

  it('uses weights 450–800 only', () => {
    for (const entry of Object.values(textScale)) {
      expect(entry.weight).toBeGreaterThanOrEqual(fontAxisLimits.weight.min);
      expect(entry.weight).toBeLessThanOrEqual(fontAxisLimits.weight.max);
    }
  });

  it('shrinks the headline and page title on phones', () => {
    const classes = textClasses();
    expect(classes).toContain(
      '@media (max-width: 639px) { .text-title-1 { font-size: 1.75rem; line-height: 2.125rem; } }',
    );
    expect(classes).toContain(
      '@media (max-width: 639px) { .text-display { font-size: 2.25rem; line-height: 2.625rem; } }',
    );
    expect(classes).not.toMatch(/text-transform:\s*uppercase|letter-spacing|monospace/);
  });

  it('steps the headline down to 30 px on a phone held either way, after the compact step', () => {
    expect(PHONE_MEDIA).toBe('(max-width: 479px), (max-width: 1023px) and (max-height: 479px)');
    const rules = textRulesCss('h1', textScale.display).split('\n');
    expect(rules).toEqual([
      expect.stringMatching(/^h1 \{ font-family: 'Archivo'.*font-size: 3\.125rem/),
      '@media (max-width: 639px) { h1 { font-size: 2.25rem; line-height: 2.625rem; } }',
      `@media ${PHONE_MEDIA} { h1 { font-size: 1.875rem; line-height: 2.25rem; } }`,
    ]);
    expect(textClasses()).toContain(
      `@media ${PHONE_MEDIA} { .text-display { font-size: 1.875rem; line-height: 2.25rem; } }`,
    );
  });

  it('sets words at normal width and anything measured condensed with tabular figures', () => {
    for (const name of ['body', 'bodyLarge', 'label', 'caption'] as const) {
      expect(textScale[name]).not.toHaveProperty('width');
    }
    for (const name of ['readout', 'readoutInline', 'codeField'] as const) {
      expect(textScale[name]).toMatchObject({ width: fontWidth.readout, tabularNums: true });
    }
    expect(textClasses()).toMatch(
      /\.text-readout \{[^}]*font-stretch: 76%[^}]*font-variant-numeric: tabular-nums/,
    );
  });

  it('keeps the old spacing names as aliases of the new scale', () => {
    expect(spacing).toMatchObject({ xs: 4, sm: 8, md: 16, lg: 24, xl: 32 });
    expect(Object.values(space)).toEqual([4, 8, 12, 16, 20, 24, 32, 40, 48, 64]);
    // Three radii with jobs: 6 a marker plate, 10 to 12 controls and plates, 16 a sheet's top.
    expect(radii).toMatchObject({ sm: 6, md: 10, lg: 12, xl: 16, full: 999, sheetTop: 16 });
  });

  it('declares spacing and motion variables, instant under reduced motion', () => {
    const root = rootVariablesCss();
    expect(root).toContain('--space-1: 4px;');
    expect(root).toContain('--space-xs: 4px;');
    expect(root).toContain('--radius-lg: 12px;');
    expect(root).toContain('--control-border: 1.5px;');
    expect(root).toContain('--motion-fast: 120ms;');
    expect(root).toContain(
      '@media (prefers-reduced-motion: reduce) { :root { --motion-fast: 0ms; --motion-base: 0ms; --map-chrome-fade: 0ms; } }',
    );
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

describe('red light (night)', () => {
  const red = themes.red;
  /** #RRGGBB(AA) → 0 to 255 channels. */
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  /** WCAG relative luminance: white is 1. */
  const lum = (hex: string) => (contrastRatio(hex, '#000000') - 1) / 20;
  /** Everything red light draws: its tokens, the HUD fill and the map's picture. */
  const drawn = [
    ...Object.entries(red.colors),
    ['hud', red.effects.hud.slice(0, 7)],
    ['mapBacking', red.effects.mapBacking.slice(0, 7)],
    ...Object.entries({
      text: mapPictures.red.text,
      halo: mapPictures.red.halo,
      backing: mapPictures.red.backing.slice(0, 7),
      you: mapPictures.red.you,
      ground: mapPictures.red.ground,
      line: mapPictures.red.line.stroke,
      lineCasing: mapPictures.red.line.casing,
      zone: mapPictures.red.zone.color,
      zoneHalo: mapPictures.red.zone.halo,
      shared: mapPictures.red.shared.color,
      sharedHalo: mapPictures.red.shared.halo,
      veil: RED_LIGHT_IMAGERY.veil,
      worstGround: HUD_WORST_GROUND.red,
    }),
  ] as [string, string][];

  it.each(drawn)('draws %s (%s) as a red: never blue, never green, never grey-white', (_, hex) => {
    const [r, g, b] = rgb(hex) as [number, number, number];
    expect(b).toBeLessThanOrEqual(g);
    // A red leads; the near-black surfaces may lead only a little (they are almost black).
    expect(g).toBeLessThanOrEqual(Math.max(0.45 * r, 50));
    if (r > 50) expect(r).toBeGreaterThan(g);
  });

  it.each(drawn)('draws %s (%s) dim: nothing bright on the screen before dawn', (_, hex) => {
    // About a third of white at most (dark's text is 0.85, daylight's page 0.93).
    expect(lum(hex)).toBeLessThanOrEqual(0.35);
  });

  it('greys and dims the imagery under a red veil, and the HUD stays readable over it', () => {
    expect(RED_LIGHT_IMAGERY.saturation).toBe(-1);
    expect(RED_LIGHT_IMAGERY.brightnessMax).toBeLessThan(0.5);
    const hud = blendOver(red.colors.plate, HUD_WORST_GROUND.red, HUD_ALPHA);
    for (const fg of HUD_TEXT_TOKENS)
      expect(contrastRatio(red.colors[fg], hud)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  });

  it('keeps words on the map readable on their halo, and the lines on their casing', () => {
    const p = mapPictures.red;
    expect(contrastRatio(p.text, p.halo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    for (const mark of [p.line.stroke, p.zone.color, p.shared.color, p.you])
      expect(contrastRatio(mark, p.halo)).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
  });

  it('draws a legend swatch of the imagery the way the map draws that imagery', () => {
    expect(imageryColor('#3D80D6', mapPictures.dark)).toBe('#3D80D6');
    expect(imageryColor('#FFFFFF', mapPictures.red)).toBe(HUD_WORST_GROUND.red);
    for (const swatch of ['#3D80D6', '#F2D21B', '#8FD8CE', '#000000']) {
      const [r, g, b] = rgb(imageryColor(swatch, mapPictures.red)) as [number, number, number];
      expect(b).toBeLessThanOrEqual(g);
      expect(r).toBeGreaterThan(g);
      expect(lum(imageryColor(swatch, mapPictures.red))).toBeLessThanOrEqual(0.35);
    }
    expect(imageryVeil(mapPictures.dark)).toBeNull();
    // A white thumbnail under the veil comes out no brighter than the map's brightest ground.
    const veil = imageryVeil(mapPictures.red)!;
    expect(lum(blendOver(veil.color, '#FFFFFF', veil.opacity))).toBeLessThanOrEqual(
      lum(HUD_WORST_GROUND.red) + 0.01,
    );
  });

  it('draws dark and daylight maps the same picture, as before', () => {
    expect(mapPictures.light).toBe(mapPictures.dark);
    expect(mapPictures.dark).toMatchObject({
      text: colors.text,
      halo: colors.mapHalo,
      you: colors.accent,
      imagery: null,
    });
  });

  it('is a dark theme to the platform (status bar, keyboards)', () => {
    expect(red.colorScheme).toBe('dark');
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
