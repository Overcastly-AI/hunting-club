// The web's theme stylesheets: the --theme- variables, the base stylesheet and the bootstrap script
// that picks the theme before the page draws.
import { runInNewContext } from 'node:vm';
import {
  baseCss,
  fontFallbackCss,
  rootVariablesCss,
  themeBootstrapJs,
  themeCss,
  themeVariables,
} from '../../src/css';
import {
  THEME_ATTRIBUTE,
  DEFAULT_THEME_PREFERENCE,
  THEME_PREFERENCES,
  THEME_STORAGE_KEY,
  themes,
} from '../../src/theme';
import { fontFallback, webFontStack } from '../../src/type';
import { THEME_NAMES } from './helpers/theme';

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
