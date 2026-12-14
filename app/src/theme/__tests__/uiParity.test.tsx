// The app's theme object equals the web's generated theme.css (packages/ui/src/theme.css), for
// every colour and effect in both themes, every radius, and every type and control size the
// app uses (touch). Both are generated from @huntclub/design's theme.ts; this holds them equal.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { UI_FONT_FACES, UI_MIN_TEXT } from '@huntclub/design';
import { render, screen } from '@testing-library/react-native';
import { Users } from 'lucide-react-native';
import { StyleSheet, Text } from 'react-native';

import { offRedLight } from '@huntclub/design/testing';
import { iconsOf } from '../../test-utils/icons';
import { colorsOnScreen } from '../../test-utils/themeAudit';
import { ThemeOverride, uiText, uiThemes } from '..';
import {
  Alert,
  ALERT_VARIANTS,
  Avatar,
  Badge,
  BADGE_VARIANTS,
  Button,
  BUTTON_SIZE_CONTROL,
  BUTTON_SIZES,
  BUTTON_VARIANTS,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Label,
  RadioGroup,
  RadioGroupItem,
  Sheet,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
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

// Each hand-ported component (app/src/ui), rendered and measured, against the web kit
// (packages/ui/src/components): the web's class names the size, radius or type style, both are
// generated from ui.ts, and the app's drawn value equals that token.
const ui = uiThemes.dark;
const KIT = join(__dirname, '..', '..', '..', '..', 'packages', 'ui', 'src', 'components');
const web = (file: string) =>
  readFileSync(join(KIT, file.includes('/') ? `${file}.ts` : `${file}.tsx`), 'utf8');
const flat = (style: unknown) =>
  (StyleSheet.flatten(style as never) ?? {}) as Record<string, number | string | undefined>;
/** Tailwind's spacing step (4 px): `p-3` is 12. */
const step = (n: number) => n * 4;
/** A rendered node's own style. */
const styleOf = (node: unknown) => flat((node as { props: { style: unknown } }).props.style);
const textOf = styleOf;
const typeOf = (name: keyof typeof ui.text) => ({
  fontSize: ui.text[name].size,
  lineHeight: ui.text[name].lineHeight,
});

/** One row of the parity table: what was measured, what the web says, and the token. */
type Row = [label: string, measured: unknown, webClass: string, webFile: string, token: unknown];
const check = (rows: Row[]) => {
  for (const [label, measured, webClass, file, token] of rows) {
    expect([label, web(file).includes(webClass)]).toEqual([label, true]);
    expect([label, measured]).toEqual([label, token]);
  }
};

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
          textOf(screen.getByText('Go')).fontSize,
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
      const label = textOf(screen.getByText('Go'));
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
          fontSize: textOf(screen.getByText('Open')).fontSize,
          lineHeight: textOf(screen.getByText('Open')).lineHeight,
        },
        'text-badge',
        'badge',
        typeOf('badge'),
      ],
    ]);
    expect(web('badge')).toContain(`${variant}:`);
  });
});

describe('each app component measures as the web kit, per variant and size', () => {
  it('Badge count: 20 tall and at least 20 wide', async () => {
    await render(<Badge size="count" label="3" />);
    const box = flat(screen.getByLabelText('3').props.style);
    check([
      ['count height', box.minHeight, 'h-count', 'badge', ui.control.count],
      ['count width', box.minWidth, 'min-w-count', 'badge', ui.control.count],
    ]);
  });

  it('Card: radius lg, padding 16, title 16/24', async () => {
    const view = await render(
      <Card>
        <CardHeader>
          <CardTitle>Club</CardTitle>
        </CardHeader>
        <CardContent>
          <Text>Body</Text>
        </CardContent>
      </Card>,
    );
    const card = styleOf(view.container.children[0]);
    check([
      ['card radius', card.borderRadius, 'rounded-lg', 'card', ui.radius.lg],
      ['card padding', card.paddingVertical, 'py-4', 'card', step(4)],
      ['card gap', card.gap, 'gap-4', 'card', step(4)],
      [
        'card title',
        {
          fontSize: textOf(screen.getByText('Club')).fontSize,
          lineHeight: textOf(screen.getByText('Club')).lineHeight,
        },
        'text-title',
        'card',
        typeOf('title'),
      ],
    ]);
  });
});

describe('each app component measures as the web kit, per variant and size', () => {
  it.each(ALERT_VARIANTS)(
    'Alert %s: radius lg, padding 12, body type, 20 icon',
    async (variant) => {
      await render(<Alert variant={variant}>Heads up</Alert>);
      const box = styleOf(screen.getByLabelText('Heads up').parent);
      check([
        [`${variant} radius`, box.borderRadius, 'rounded-lg', 'alert', ui.radius.lg],
        [`${variant} padding`, box.padding, 'p-3', 'alert', step(3)],
        [
          `${variant} type`,
          {
            fontSize: textOf(screen.getByText('Heads up')).fontSize,
            lineHeight: textOf(screen.getByText('Heads up')).lineHeight,
          },
          'text-body',
          'alert',
          typeOf('body'),
        ],
      ]);
      expect(web('alert')).toContain(`${variant}:`);
    },
  );

  it('Input and Textarea: 44 tall, radius md, 16 px text; Textarea at least 64', async () => {
    await render(
      <>
        <Input accessibilityLabel="Email" />
        <Textarea accessibilityLabel="Notes" />
      </>,
    );
    const input = flat(screen.getByLabelText('Email').props.style);
    const area = flat(screen.getByLabelText('Notes').props.style);
    check([
      ['input height', input.minHeight, 'h-field', 'input', ui.control.field],
      ['input padding', input.paddingHorizontal, 'px-3', 'input', step(3)],
      ['input radius', input.borderRadius, 'rounded-md', 'input', ui.radius.md],
      [
        'input type',
        { fontSize: input.fontSize, lineHeight: input.lineHeight },
        'text-field',
        'input',
        typeOf('field'),
      ],
      ['textarea height', area.minHeight, 'min-h-16', 'textarea', step(16)],
    ]);
  });
});

describe('each app component measures as the web kit, per variant and size', () => {
  // The field's caret and selection are the theme's accent, never the system's blue (iOS) or teal
  // (Android): a search typed over a Red light map stays in its reds (UI Director, 2026-12-11).
  it('Input: its caret and selection in the theme’s accent, Red light’s reds over its map', async () => {
    const { container } = await render(
      <ThemeOverride name="red">
        <Input accessibilityLabel="Place or address" defaultValue="Cass County" />
      </ThemeOverride>,
    );
    const field = screen.getByLabelText('Place or address');
    expect(field.props.selectionColor).toBe(uiThemes.red.colors.primary);
    expect(field.props.cursorColor).toBe(uiThemes.red.colors.primary);
    expect(offRedLight(colorsOnScreen(container))).toEqual([]);
  });

  // iOS's keyboard follows the theme the field is drawn in, not the app's: a daylight app's search
  // over a Red light or Night Scout map (MapSurfaces, a ThemeOverride) brings up the dark
  // keyboard, never the white one (UI Director's review of PR 371, 2026-12-11).
  it.each(['red', 'dark'] as const)(
    'Input: the dark iOS keyboard in a %s field over a map in a daylight app',
    async (surface) => {
      await render(
        <ThemeOverride name="light">
          <Input accessibilityLabel="Page field" />
          <ThemeOverride name={surface}>
            <Input accessibilityLabel="Place or address" />
          </ThemeOverride>
        </ThemeOverride>,
      );
      expect(screen.getByLabelText('Page field').props.keyboardAppearance).toBe('light');
      expect(screen.getByLabelText('Place or address').props.keyboardAppearance).toBe('dark');
    },
  );

  it('Label: 16/20/500 on touch', async () => {
    await render(<Label>Email</Label>);
    const text = textOf(screen.getByText('Email', { includeHiddenElements: true }));
    check([
      [
        'label type',
        { fontSize: text.fontSize, lineHeight: text.lineHeight },
        'text-label',
        'label',
        typeOf('label'),
      ],
    ]);
  });
});

describe('each app component measures as the web kit, per variant and size', () => {
  it('Switch, Checkbox and radio: 40 x 24 with an 18 knob; 20 boxes', async () => {
    await render(
      <>
        <Switch checked accessibilityLabel="Stands" onCheckedChange={jest.fn()} />
        <Checkbox checked accessibilityLabel="Share" onCheckedChange={jest.fn()} />
        <RadioGroup value="a" onValueChange={jest.fn()}>
          <RadioGroupItem value="a" label="Aerial" />
        </RadioGroup>
      </>,
    );
    const sw = screen.getByRole('switch', { name: 'Stands' });
    const track = styleOf(sw);
    const knob = styleOf(sw.children[0]);
    const box = flat(screen.getByRole('checkbox', { name: 'Share' }).props.style);
    const radio = screen.getByRole('radio', { name: 'Aerial' });
    const ring = styleOf(radio.children[radio.children.length - 1]);
    check([
      ['switch width', track.width, 'w-switch-width', 'switch', ui.control.switchWidth],
      ['switch height', track.height, 'h-switch-height', 'switch', ui.control.switchHeight],
      ['switch knob', knob.width, 'size-switch-knob', 'switch', ui.control.switchKnob],
      ['switch radius', track.borderRadius, 'rounded-full', 'switch', ui.radius.full],
      ['checkbox size', box.width, 'size-check', 'checkbox', ui.control.check],
      ['checkbox radius', box.borderRadius, 'rounded-sm', 'checkbox', ui.radius.sm],
      ['radio size', ring.width, 'size-check', 'radio-group', ui.control.check],
      ['radio radius', ring.borderRadius, 'rounded-full', 'radio-group', ui.radius.full],
    ]);
  });
});

describe('each app component measures as the web kit, per variant and size', () => {
  it('Tabs: a 40 track (radius lg) of 34 triggers (radius md), label type', async () => {
    await render(
      <Tabs value="a" onValueChange={jest.fn()}>
        <TabsList>
          <TabsTrigger value="a" label="Everyone" />
        </TabsList>
      </Tabs>,
    );
    const trigger = screen.getByRole('tab', { name: 'Everyone' });
    const list = styleOf(trigger.parent);
    const box = flat(trigger.props.style);
    const text = textOf(screen.getByText('Everyone'));
    check([
      ['tabs track', list.minHeight, 'h-tabs', 'tabs', ui.control.tabs],
      ['tabs track radius', list.borderRadius, 'rounded-lg', 'tabs', ui.radius.lg],
      ['tabs trigger', box.minHeight, 'h-tabs-trigger', 'tabs', ui.control.tabsTrigger],
      ['tabs trigger radius', box.borderRadius, 'rounded-md', 'tabs', ui.radius.md],
      ['tabs trigger padding', box.paddingHorizontal, 'px-3', 'tabs', step(3)],
      [
        'tabs label',
        { fontSize: text.fontSize, lineHeight: text.lineHeight },
        'text-label',
        'tabs',
        typeOf('label'),
      ],
    ]);
  });

  it.each([
    ['default', 'size-avatar', 'avatar'],
    ['sm', 'size-avatar-sm', 'avatarSm'],
  ] as const)('Avatar %s: its size, round, 13/600 initials', async (size, webClass, token) => {
    await render(<Avatar size={size} initials="DB" accessibilityLabel="Dale" />);
    const box = flat(screen.getByLabelText('Dale').props.style);
    const text = textOf(screen.getByText('DB'));
    check([
      [`avatar ${size}`, box.width, webClass, 'avatar', ui.control[token]],
      [`avatar ${size} radius`, box.borderRadius, 'rounded-full', 'avatar', ui.radius.full],
      [
        `avatar ${size} initials`,
        { fontSize: text.fontSize, lineHeight: text.lineHeight },
        'text-initials',
        'avatar',
        typeOf('initials'),
      ],
    ]);
  });
});

describe('each app component measures as the web kit, per variant and size', () => {
  it('Sheet: top radius xl, the 17/24 title, a ghost icon-sm close', async () => {
    await render(
      <Sheet visible title="Map layers" onClose={jest.fn()}>
        <Text>Body</Text>
      </Sheet>,
    );
    const title = textOf(screen.getByText('Map layers'));
    const close = flat(screen.getByRole('button', { name: 'Close' }).props.style);
    const panel = styleOf(
      screen.getByRole('header', { name: 'Map layers' }).parent!.parent!.parent,
    );
    check([
      ['sheet radius', panel.borderTopLeftRadius, 'rounded-t-xl', 'sheet', ui.radius.xl],
      [
        'sheet title',
        { fontSize: title.fontSize, lineHeight: title.lineHeight },
        'text-sheet-title',
        'sheet',
        typeOf('sheetTitle'),
      ],
      ['sheet close', close.width, 'size="icon-sm"', 'sheet', ui.control.controlIconSm],
    ]);
  });

  it('every type style the kit draws is a static Archivo cut at its weight', () => {
    for (const name of Object.keys(ui.text) as (keyof typeof ui.text)[]) {
      expect([name, uiText(name).fontFamily]).toEqual([name, UI_FONT_FACES[ui.text[name].weight]]);
      expect(uiText(name).fontSize).toBeGreaterThanOrEqual(UI_MIN_TEXT);
    }
  });
});
