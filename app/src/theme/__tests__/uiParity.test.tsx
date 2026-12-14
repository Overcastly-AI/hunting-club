// The app's theme object equals the web's generated theme.css (packages/ui/src/theme.css), for
// every colour and effect in both themes, every radius, and every type and control size the
// app uses (touch). Both are generated from @huntclub/design's theme.ts; this holds them equal.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen } from '@testing-library/react-native';
import { Users } from 'lucide-react-native';

import { iconsOf } from '../../test-utils/icons';
import { flat } from '../../test-utils/styles';
import { check, step, styleOf, typeOf, ui, web } from '../../test-utils/uiParity';
import { uiThemes } from '..';
import {
  Badge,
  BADGE_VARIANTS,
  Button,
  BUTTON_SIZE_CONTROL,
  BUTTON_SIZES,
  BUTTON_VARIANTS,
} from '../../ui';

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

describe('each app component measures as the web kit, per variant and size', () => {
  it.each(BUTTON_SIZES)('Button size %s: height, padding, radius and label type', async (size) => {
    await render(<Button size={size} icon={Users} label="Go" onPress={jest.fn()} />);
    const box = flat(screen.getByRole('button', { name: 'Go' }).props.style);
    const height = ui.control[BUTTON_SIZE_CONTROL[size]];
    const webSize = {
      sm: 'h-control-sm gap-1.5 px-3',
      default: 'h-control px-4',
      lg: 'h-control-lg px-6',
      icon: 'size-control-icon',
      'icon-sm': 'size-control-icon-sm',
    }[size];
    const padding = { sm: step(3), default: step(4), lg: step(6), icon: 0, 'icon-sm': 0 }[size];
    check([
      [`${size} height`, box.minHeight, webSize, 'button', height],
      [`${size} padding`, box.paddingHorizontal ?? 0, webSize, 'button', padding],
      [`${size} radius`, box.borderRadius, 'rounded-md', 'button', ui.radius.md],
      [
        `${size} icon`,
        iconsOf(screen.root!, Users)[0]?.size,
        'size-icon',
        '../lib/styles',
        ui.control.icon,
      ],
      [
        `${size} hit`,
        height + Number(screen.getByRole('button', { name: 'Go' }).props.hitSlop.top) * 2,
        'hit',
        '../lib/styles',
        ui.control.hit,
      ],
    ]);
    if (size !== 'icon' && size !== 'icon-sm')
      check([
        [
          `${size} label`,
          styleOf(screen.getByText('Go')).fontSize,
          'text-label',
          'button',
          ui.text.label.size,
        ],
      ]);
  });
});

describe('each app component measures as the web kit, per variant and size', () => {
  it.each(BUTTON_VARIANTS)(
    'Button variant %s: the same height and type at every variant',
    async (variant) => {
      await render(<Button variant={variant} label="Go" onPress={jest.fn()} />);
      const box = flat(screen.getByRole('button', { name: 'Go' }).props.style);
      const label = styleOf(screen.getByText('Go'));
      expect([label.fontSize, label.lineHeight]).toEqual([
        ui.text.label.size,
        ui.text.label.lineHeight,
      ]);
      expect(box.borderRadius).toBe(ui.radius.md);
      // `link` is drawn as tall as its words (h-auto), its hit area still 48.
      expect(box.minHeight).toBe(
        variant === 'link' ? ui.text.label.lineHeight : ui.control.control,
      );
      expect(web('button')).toContain(`${variant}:`);
    },
  );

  it.each(BADGE_VARIANTS)('Badge %s: 22 tall, radius md, 13/16 type, 14 icon', async (variant) => {
    await render(<Badge variant={variant} icon={Users} label="Open" />);
    const box = flat(screen.getByLabelText('Open').props.style);
    check([
      [`${variant} height`, box.minHeight, 'h-badge', 'badge', ui.control.badge],
      [`${variant} padding`, box.paddingHorizontal, 'px-2', 'badge', step(2)],
      [`${variant} radius`, box.borderRadius, 'rounded-md', 'badge', ui.radius.md],
      [
        `${variant} icon`,
        iconsOf(screen.root!, Users)[0]?.size,
        'size-badge-icon',
        'badge',
        ui.control.badgeIcon,
      ],
      [
        `${variant} type`,
        {
          fontSize: styleOf(screen.getByText('Open')).fontSize,
          lineHeight: styleOf(screen.getByText('Open')).lineHeight,
        },
        'text-badge',
        'badge',
        typeOf('badge'),
      ],
    ]);
    expect(web('badge')).toContain(`${variant}:`);
  });
});
