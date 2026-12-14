import { APP_DESCRIPTION, APP_NAME, VIEWPORT_META } from '@huntclub/shared/app';
import { siteHeadTags } from '../../site-head';
import {
  MIN_TEXT_CONTRAST,
  MIN_UI_CONTRAST,
  colors,
  contrastRatio,
  CSS_LAYER_ORDER,
  FAVICON_SVG,
  fontSize,
  logoMarkSvg,
  mapChrome,
  mapPlanColors,
  sizes,
  textScale,
  THEME_ATTRIBUTE,
  THEME_STORAGE_KEY,
  themeBootstrapJs,
  themeCss,
  DEFAULT_THEME_PREFERENCE,
  themes,
  uiColors,
  uiControl,
  uiThemeCss,
} from '@huntclub/design';
import { buttonVariants } from '@huntclub/ui/components/button';
import { fieldClasses } from '@huntclub/ui/components/input';
import type { Plugin } from 'vite';
import { themeBootstrap, themeBootstrapFileName } from '../../theme-bootstrap';
import { globalCss, textStyleCss, tokenVariables } from '../theme/css';
import { readThemePreference } from '../theme/preference';
import { listRow } from '../shell/listRow';

describe('web theme from @huntclub/design: tokens, targets and text', () => {
  it('exposes every color token as a CSS variable with the same value', () => {
    const vars = tokenVariables();
    expect(vars['--color-surface']).toBe(colors.surface);
    expect(vars['--color-surface-raised']).toBe(colors.surfaceRaised);
    expect(vars['--color-accent']).toBe(colors.accent);
    expect(Object.keys(vars).filter((k) => k.startsWith('--color-'))).toHaveLength(
      Object.keys(colors).length + Object.keys(mapPlanColors).length,
    );
    expect(vars['--color-map-ground']).toBe(mapPlanColors.mapGround);
  });

  it('keeps tap targets at 48 px and primary buttons at the spec height', () => {
    // One tap minimum: sizes.minTapTarget, drawn on the web as the kit's --ui-hit (no --tap-min).
    expect(uiThemeCss()).toContain(`--ui-hit: ${sizes.minTapTarget}px;`);
    expect(tokenVariables()).not.toHaveProperty('--tap-min');
    expect(tokenVariables()).not.toHaveProperty('--button-min-height');
    expect(sizes.minTapTarget).toBe(48);
    expect(uiControl.hit).toEqual({ desktop: 48, touch: 48 });
    // A primary Button: 36 on a desktop, 40 on touch, its hit area 48 on a coarse pointer.
    const primary = buttonVariants();
    expect(primary).toContain('h-control ');
    expect(primary).toMatch(/\bhit\b/);
    expect(uiControl.control).toEqual({ desktop: 36, touch: 40 });
    // Fields: 36 on a desktop, 44 on touch (redesign spec 3).
    expect(fieldClasses).toContain('h-field');
    expect(uiControl.field).toEqual({ desktop: 36, touch: 44 });
    // Panel list rows: 40 on a desktop, the 48 px hit on touch (the shared listRow).
    expect(listRow).toContain('h-list-row');
  });

  it('sets body text at 16 px or more in Archivo with the shared axes', () => {
    expect(textStyleCss(textScale.body)).toBe(
      `font-family: 'Archivo', 'Archivo fallback', ui-sans-serif, system-ui, sans-serif; font-weight: 450; font-stretch: 100%; font-size: ${fontSize.body / 16}rem; line-height: ${24 / 16}rem`,
    );
    // rem, so text follows the reader's browser text size; 1rem is 16 px by default.
    expect(fontSize.body / 16).toBeGreaterThanOrEqual(1);
    expect(textStyleCss(textScale.sheetTitle)).toContain('font-stretch: 88%');
    expect(fontSize.body).toBeGreaterThanOrEqual(16);
  });
});

describe('web theme from @huntclub/design: inputs, layers and type', () => {
  it('outlines inputs at 3:1 or better in both themes, and focuses them in the focus colour', () => {
    expect(fieldClasses).toContain('border-input');
    expect(fieldClasses).toContain('focus-visible:ring-ring');
    for (const theme of Object.values(themes)) {
      expect(uiColors(theme)).toMatchObject({
        input: theme.colors.borderControl,
        ring: theme.colors.focusRing,
      });
      for (const bg of ['canvas', 'plate'] as const) {
        for (const edge of ['borderControl', 'focusRing'] as const) {
          expect(contrastRatio(theme.colors[edge], theme.colors[bg])).toBeGreaterThanOrEqual(
            MIN_UI_CONTRAST,
          );
        }
      }
    }
  });

  it('puts the base stylesheet in the base cascade layer, under the kit and its utilities', () => {
    expect(globalCss().startsWith(`${CSS_LAYER_ORDER}\n@layer base {`)).toBe(true);
    expect(globalCss()).not.toMatch(/@layer legacy \{/);
  });

  it('loads Archivo as WOFF2 with font-display swap', () => {
    expect(globalCss()).toMatch(/src: url\('[^']*Archivo-Latin[^']*\.woff2'\) format\('woff2'\)/);
    expect(globalCss()).toContain('font-display: swap');
  });

  it('never uses all-caps or letter-spaced labels (only a zone name on the map is spaced)', () => {
    const css = globalCss().replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/text-transform:\s*uppercase/);
    expect(css).not.toMatch(/letter-spacing/);
    // The one exception (UI Director, 2026-11-29): a zone's mixed-case name over the ground,
    // spaced by its own text style (text-zone-label), never the legacy layer.
    expect(mapChrome.labels.zone.letterSpacing).toBeGreaterThan(0);
  });
});

describe('web theme from @huntclub/design: contrast', () => {
  it('only pairs text and backgrounds at 4.5:1 or better', () => {
    const palette = { ...colors, ...mapPlanColors };
    const pairs: [keyof typeof palette, keyof typeof palette][] = [
      ['text', 'surface'],
      ['textSecondary', 'surface'],
      ['text', 'surfaceRaised'],
      ['textSecondary', 'surfaceRaised'],
      ['accent', 'surfaceRaised'], // active nav item
      ['surface', 'accent'], // primary button label
      ['alert', 'surface'], // error messages
      ['alert', 'surfaceRaised'], // errors inside the sign-in card and panels
      ['surface', 'text'], // QR modules on their light background
      ['text', 'mapHalo'], // map labels over their halo
      ['text', 'mapGround'], // map labels on the club plan's ground
    ];
    for (const [fg, bg] of pairs) {
      expect(contrastRatio(palette[fg], palette[bg])).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    }
  });
});

describe('page head and favicon', () => {
  it('take the name, description and theme color from the shared sources', () => {
    const attrs = siteHeadTags().map((t) => ('attrs' in t ? t.attrs : { title: t.children }));
    expect(attrs).toContainEqual({ title: APP_NAME });
    expect(attrs).toContainEqual({ name: 'description', content: APP_DESCRIPTION });
    expect(attrs).toContainEqual({ name: 'theme-color', content: colors.surface });
    expect(attrs).toContainEqual({ name: 'color-scheme', content: 'dark light' });
    // The shared viewport, under the notch (viewport-fit=cover); index.html carries no copy.
    expect(attrs).toContainEqual({ name: 'viewport', content: VIEWPORT_META });
    expect(VIEWPORT_META).toContain('viewport-fit=cover');
    expect(VIEWPORT_META).not.toMatch(/user-scalable|maximum-scale/);
    expect(attrs).toContainEqual(expect.objectContaining({ rel: 'icon', href: `/${FAVICON_SVG}` }));
  });

  it('draws the logo only in token colors', () => {
    const used = logoMarkSvg().match(/#[0-9A-Fa-f]{6}/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const color of used) expect(Object.values(colors)).toContain(color);
  });
});

describe('dark and light themes', () => {
  it('ships the generated theme CSS in the stylesheet', () => {
    expect(globalCss()).toContain(themeCss());
  });

  /** One of the plugin's hooks as the plain function it is here. */
  const hook = (plugin: Plugin, name: keyof Plugin) =>
    plugin[name] as unknown as (...args: unknown[]) => unknown;

  it('loads the theme bootstrap from its own fingerprinted file, not an inline script', () => {
    const plugin = themeBootstrap();
    hook(plugin, 'configResolved')({ base: '/app/', command: 'build' });
    const emitted: unknown[] = [];
    hook(plugin, 'generateBundle').call({ emitFile: (f: unknown) => emitted.push(f) });
    const file = themeBootstrapFileName();
    expect(file).toMatch(/^assets\/theme-[0-9a-f]{10}\.js$/);
    expect(emitted).toEqual([{ type: 'asset', fileName: file, source: themeBootstrapJs() }]);
    expect(hook(plugin, 'transformIndexHtml')()).toEqual([
      { tag: 'script', attrs: { src: `/app/${file}` }, injectTo: 'head-prepend' },
    ]);
  });

  it('starts a fresh browser on System: no data-theme, so the device decides', () => {
    expect(DEFAULT_THEME_PREFERENCE).toBe('system');
    localStorage.removeItem(THEME_STORAGE_KEY);
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- runs the generated inline script, as the browser does
    new Function(themeBootstrapJs())();
    expect(document.documentElement.hasAttribute(THEME_ATTRIBUTE)).toBe(false);
    expect(readThemePreference()).toBe('system');
  });

  it('sets data-theme from the stored choice before the app runs', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- runs the generated inline script, as the browser does
    new Function(themeBootstrapJs())();
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('light');
    localStorage.removeItem(THEME_STORAGE_KEY);
    document.documentElement.removeAttribute(THEME_ATTRIBUTE);
  });
});
