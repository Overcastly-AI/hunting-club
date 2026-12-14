// Each hand-ported component (app/src/ui) against the web kit (packages/ui/src/components):
// Badge, Card, Input, Label, the toggles, Tabs and Sheet, and the kit's type cuts.

import { UI_FONT_FACES, UI_MIN_TEXT } from '@huntclub/design';
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { offRedLight } from '@huntclub/design/testing';
import { colorsOnScreen } from '../../test-utils/themeAudit';
import { flat } from '../../test-utils/styles';
import { check, step, styleOf, typeOf, ui, web } from '../../test-utils/uiParity';
import { ThemeOverride, uiText, uiThemes } from '..';
import {
  Alert,
  ALERT_VARIANTS,
  Avatar,
  Badge,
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
          fontSize: styleOf(screen.getByText('Club')).fontSize,
          lineHeight: styleOf(screen.getByText('Club')).lineHeight,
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
            fontSize: styleOf(screen.getByText('Heads up')).fontSize,
            lineHeight: styleOf(screen.getByText('Heads up')).lineHeight,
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
    const text = styleOf(screen.getByText('Email', { includeHiddenElements: true }));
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
    const text = styleOf(screen.getByText('Everyone'));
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
    const text = styleOf(screen.getByText('DB'));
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
    const title = styleOf(screen.getByText('Map layers'));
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
