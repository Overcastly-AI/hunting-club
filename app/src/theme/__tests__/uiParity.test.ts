// The app's theme object equals the web's generated theme.css (packages/ui/src/theme.css), for
// every colour and effect in both themes, every radius, and every type and control size the
// app uses (touch). Both are generated from @huntclub/design's theme.ts; this holds them equal.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { uiThemes } from '..';

const CSS = readFileSync(
  join(__dirname, '..', '..', '..', '..', 'packages', 'ui', 'src', 'theme.css'),
  'utf8',
);

/** The declarations of the first block whose selector line is exactly `selector`. */
function block(selector: string, from = 0): Record<string, string> {
  const start = CSS.indexOf(`${selector} {`, from);
  if (start < 0) throw new Error(`No "${selector}" block in theme.css`);
  const body = CSS.slice(CSS.indexOf('{', start) + 1, CSS.indexOf('}', start));
  return Object.fromEntries(
    body
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]),
  );
}

const dark = block(':root,\n[data-theme="dark"]');
const light = block('[data-theme="light"]');
const theme = block('@theme inline');
const desktopSizes = block(':root', CSS.indexOf(':root {'));
const touchSizes = { ...desktopSizes, ...block(':root', CSS.indexOf('@media (max-width')) };
const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const px = (value: string | undefined) =>
  value?.endsWith('rem') ? parseFloat(value) * 16 : parseFloat(value ?? 'NaN');

describe('the app theme equals the web CSS variables', () => {
  it.each([
    ['dark', dark],
    ['light', light],
  ] as const)('%s: every colour and effect', (name, css) => {
    const ui = uiThemes[name];
    expect(css['color-scheme']).toBe(ui.colorScheme);
    for (const [variable, value] of Object.entries({ ...ui.colors, ...ui.effects }))
      expect([variable, css[`--${variable}`]]).toEqual([variable, value]);
    // And nothing in the CSS that the app lacks.
    const appNames = Object.keys({ ...ui.colors, ...ui.effects }).map((n) => `--${n}`);
    for (const cssName of Object.keys(css))
      if (cssName.startsWith('--') && cssName !== '--radius') expect(appNames).toContain(cssName);
  });

  it('every radius', () => {
    const { radius } = uiThemes.dark;
    expect(px(dark['--radius'])).toBe(radius.base);
    for (const name of ['sm', 'md', 'lg', 'xl'] as const)
      expect([name, px(theme[`--radius-${name}`])]).toEqual([name, radius[name]]);
  });

  it('every type-scale size, line height, weight and tracking (touch)', () => {
    for (const [name, style] of Object.entries(uiThemes.dark.text)) {
      const k = kebab(name);
      expect([name, px(touchSizes[`--ui-text-${k}`])]).toEqual([name, style.size]);
      expect([name, px(touchSizes[`--ui-text-${k}-lh`])]).toEqual([name, style.lineHeight]);
      expect([name, Number(theme[`--text-${k}--font-weight`])]).toEqual([name, style.weight]);
      expect([name, parseFloat(theme[`--text-${k}--letter-spacing`] ?? '0')]).toEqual([
        name,
        style.tracking,
      ]);
    }
  });

  it('every control size (touch)', () => {
    for (const [name, size] of Object.entries(uiThemes.dark.control))
      expect([name, px(touchSizes[`--ui-${kebab(name)}`])]).toEqual([name, size]);
  });
});
