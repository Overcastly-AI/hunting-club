import { darkTheme, lightTheme, UI_BORDER_WIDTH, uiThemes, type Theme } from '@huntclub/design';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Hand, Users } from 'lucide-react-native';
import { AccessibilityInfo, Platform, StyleSheet, Text } from 'react-native';

import { saveThemePreference } from '../../db/appState';
import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { a11yProblems, setLargeText } from '../../test-utils/a11yAudit';
import { iconsOf } from '../../test-utils/icons';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { asPhone } from '../../test-utils/platform';
import { Screen } from '../../components/Screen';
import { ThemeProvider } from '../../theme';
import {
  Alert,
  ALERT_VARIANTS,
  Avatar,
  Badge,
  BADGE_VARIANTS,
  Button,
  BUTTON_SIZES,
  BUTTON_VARIANTS,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Empty,
  KEYBOARD_SCROLL_PROPS,
  keyboardAvoidingBehavior,
  ListGroup,
  ListGroupBody,
  ListRow,
  RadioGroup,
  RadioGroupItem,
  Separator,
  Sheet,
  SHEET_CLOSE,
  Skeleton,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  TextField,
  TONES,
} from '..';

const flat = (style: unknown) =>
  (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;
const button = (name: string) => screen.getByRole('button', { name });
const dark = uiThemes.dark;

/** Renders inside a ThemeProvider forced to one theme. */
async function renderIn(theme: Theme, ui: React.ReactElement) {
  const db = createTestDatabase();
  await migrate(db, migrations);
  await saveThemePreference(db, theme.colorScheme);
  const view = await render(<ThemeProvider db={db}>{ui}</ThemeProvider>);
  await screen.findAllByText(/./);
  return view;
}

describe('Button', () => {
  it('has the web kit’s variants and sizes, by name', () => {
    expect(BUTTON_VARIANTS).toEqual([
      'default',
      'secondary',
      'outline',
      'ghost',
      'destructive',
      'link',
    ]);
    expect(BUTTON_SIZES).toEqual(['sm', 'default', 'lg', 'icon', 'icon-sm']);
  });

  it('speaks the label and detail together, and presses', async () => {
    const onPress = jest.fn();
    await render(<Button label="Log a harvest" detail="Private" onPress={onPress} />);
    await fireEvent.press(button('Log a harvest. Private'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('draws only the icon at size icon, its label still spoken', async () => {
    await render(<Button size="icon" icon={Users} label="People" onPress={jest.fn()} />);
    expect(button('People')).toBeTruthy();
    expect(screen.queryByText('People')).toBeNull();
  });

  it.each([darkTheme, lightTheme])(
    'draws disabled with its own colours, not a fade ($colorScheme)',
    async (theme) => {
      await renderIn(theme, <Button label="Send" disabled onPress={jest.fn()} />);
      const ui = uiThemes[theme.colorScheme];
      const style = flat(button('Send').props.style);
      expect(style.opacity).toBeUndefined();
      expect(style.backgroundColor).toBe(ui.colors.muted);
      expect(flat(screen.getByText('Send').props.style).color).toBe(ui.colors['muted-foreground']);
      expect(button('Send')).toBeDisabled();
    },
  );

  it('shows a spinner while loading, ignores presses and says it is busy', async () => {
    const onPress = jest.fn();
    await render(<Button label="Updating…" loading onPress={onPress} />);
    expect(button('Updating…').props.accessibilityState).toMatchObject({ busy: true });
    await fireEvent.press(button('Updating…'));
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('Button', () => {
  it('draws Ask for a Hand as an outline with a gold hand, never red', async () => {
    await render(
      <Button
        variant="outline"
        size="icon"
        icon={Hand}
        iconColor="warning"
        label="Ask for a Hand"
        detail="Pings your party"
        onPress={jest.fn()}
      />,
    );
    const style = flat(button('Ask for a Hand. Pings your party').props.style);
    expect([style.backgroundColor, style.borderColor]).toEqual([
      dark.colors.card,
      dark.colors.border,
    ]);
    expect(iconsOf(screen.root!, Hand)).toEqual([
      { size: dark.control.icon, color: dark.colors.warning },
    ]);
    expect(Object.values(style)).not.toContain(dark.colors.destructive);
  });

  it('grows its hit area to 48 with hitSlop, never by inflating the drawn box', async () => {
    await render(<Button size="sm" label="Add" onPress={jest.fn()} />);
    expect(flat(button('Add').props.style).minHeight).toBe(dark.control.controlSm);
    expect(button('Add').props.hitSlop).toMatchObject({ top: 6, bottom: 6 });
  });
});

describe('TextField (Field, Label, Input, FieldDescription, FieldError)', () => {
  it('shows the label, speaks it on the input and reads the description as its hint', async () => {
    await render(<TextField label="Name this spot (optional)" description="Up to 24 letters" />);
    expect(screen.getByLabelText('Name this spot (optional)').props.accessibilityHint).toBe(
      'Up to 24 letters',
    );
    expect(screen.getByText('Up to 24 letters')).toBeTruthy();
  });

  it('turns the edge destructive and says the error', async () => {
    await render(<TextField label="Email" error="Check the email address" />);
    const input = screen.getByLabelText('Email');
    expect(flat(input.props.style).borderColor).toBe(dark.colors.destructive);
    expect(input.props.accessibilityHint).toBe('Check the email address');
    expect(screen.getByText('Check the email address')).toBeTruthy();
  });

  it('draws the 2 px ring 2 px outside the box while focused', async () => {
    await render(<TextField label="Email" />);
    await fireEvent(screen.getByLabelText('Email'), 'focus');
    expect(flat(screen.getByLabelText('Email').props.style)).toMatchObject({
      outlineColor: dark.colors.ring,
      outlineWidth: 2,
      outlineOffset: 2,
    });
  });

  it('can hide the drawn label but keeps it spoken', async () => {
    await render(<TextField label="Message" hideLabel placeholder="Message" />);
    expect(screen.queryByText('Message')).toBeNull();
    expect(screen.getByLabelText('Message')).toBeTruthy();
  });

  it('is a Textarea at least 64 tall with multiline', async () => {
    await render(<TextField label="Notes" multiline />);
    expect(flat(screen.getByLabelText('Notes').props.style).minHeight).toBe(64);
  });
});

describe('Badge, Alert, Empty, Card, Avatar, Separator, Skeleton', () => {
  it.each(Object.keys(TONES) as (keyof typeof TONES)[])(
    'a %s badge: its icon and a word in the tone colour on its tint',
    async (tone) => {
      await render(<Badge variant={tone} label="Active" />);
      expect(flat(screen.getByLabelText('Active').props.style).backgroundColor).toBe(
        dark.colors[TONES[tone].tint],
      );
      expect(flat(screen.getByText('Active').props.style).color).toBe(
        dark.colors[TONES[tone].color],
      );
      expect(iconsOf(screen.root!, TONES[tone].icon)).toEqual([
        { size: dark.control.badgeIcon, color: dark.colors[TONES[tone].color] },
      ]);
    },
  );

  it('has the web kit’s badge and alert variants', () => {
    expect(BADGE_VARIANTS).toEqual([
      'default',
      'secondary',
      'outline',
      'success',
      'warning',
      'info',
      'destructive',
    ]);
    expect(ALERT_VARIANTS).toEqual(['default', 'warning', 'destructive', 'info', 'success']);
  });

  it('alert reads its title and text as one, and can announce itself', async () => {
    await render(
      <Alert variant="warning" title="Not sent" live>
        Your radio didn’t take the message.
      </Alert>,
    );
    const alert = screen.getByLabelText('Not sent. Your radio didn’t take the message.');
    // Android reads the live region; iOS has none, so the alert announces itself there.
    expect(alert.props.accessibilityLiveRegion).toBe('polite');
  });
});

describe('Badge, Alert, Empty, Card, Avatar, Separator, Skeleton', () => {
  it('announces live alerts and field errors on iOS, where there are no live regions', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    expect(Platform.OS).toBe('ios');
    announce.mockClear();
    await render(
      <>
        <Alert variant="warning" live>
          Not sent.
        </Alert>
        <TextField label="Code" error="That code didn’t work" />
      </>,
    );
    expect(announce.mock.calls.map(([m]) => m)).toEqual(['Not sent.', 'That code didn’t work']);
    announce.mockRestore();
  });

  it('empty has an icon, a title, a description and one action', async () => {
    await render(
      <Empty
        icon={Users}
        title="Nobody to message yet"
        action={<Button label="Pair a radio" onPress={jest.fn()} />}
      >
        People appear once your radio hears them.
      </Empty>,
    );
    expect(
      screen.getByLabelText('Nobody to message yet. People appear once your radio hears them.'),
    ).toBeTruthy();
    expect(button('Pair a radio')).toBeTruthy();
  });
});

describe('Badge, Alert, Empty, Card, Avatar, Separator, Skeleton', () => {
  it('card has a heading, a description and an action', async () => {
    await render(
      <Card>
        <CardHeader>
          <CardTitle>My harvests</CardTitle>
          <CardAction>
            <Badge label="3" size="count" />
          </CardAction>
          <CardDescription>Private unless you share them</CardDescription>
        </CardHeader>
        <CardContent>
          <Text>Body</Text>
        </CardContent>
      </Card>,
    );
    expect(screen.getByRole('header', { name: 'My harvests' })).toBeTruthy();
    expect(screen.getByText('Private unless you share them')).toBeTruthy();
  });

  it('avatar speaks its name and draws the initials; separator and skeleton are hidden', async () => {
    const view = await render(
      <>
        <Avatar initials="DB" accessibilityLabel="Dale B." />
        <Separator />
        <Skeleton height={20} />
      </>,
    );
    expect(screen.getByLabelText('Dale B.')).toBeTruthy();
    expect(screen.getByText('DB')).toBeTruthy();
    const hidden = view.container.queryAll(
      (node) => node.props.accessibilityElementsHidden === true,
    );
    expect(hidden.length).toBeGreaterThanOrEqual(2);
  });
});

describe('RadioGroup, Tabs, Switch, Checkbox', () => {
  it.each([darkTheme, lightTheme])(
    'a disabled radio row is muted words, never faded ($colorScheme)',
    async (theme) => {
      await renderIn(
        theme,
        <RadioGroup value={undefined} onValueChange={jest.fn()}>
          <RadioGroupItem value={1} label="Creek stand" detail="Cody is here" disabled />
        </RadioGroup>,
      );
      const item = screen.getByRole('radio', { name: 'Creek stand. Cody is here' });
      expect(flat(item.props.style).opacity).toBeUndefined();
      expect(flat(screen.getByText('Creek stand').props.style).color).toBe(
        uiThemes[theme.colorScheme].colors['muted-foreground'],
      );
    },
  );

  it('picks a radio and a tab', async () => {
    const onRadio = jest.fn();
    const onTab = jest.fn();
    await render(
      <>
        <RadioGroup value="aerial" onValueChange={onRadio}>
          <RadioGroupItem value="aerial" label="Aerial" />
          <RadioGroupItem value="topo" label="Topo" />
        </RadioGroup>
        <Tabs value="party" onValueChange={onTab}>
          <TabsList>
            <TabsTrigger value="party" label="Party" />
            <TabsTrigger value="direct" label="Direct" />
          </TabsList>
        </Tabs>
      </>,
    );
    expect(screen.getByRole('radio', { name: 'Aerial' }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    await fireEvent.press(screen.getByRole('radio', { name: 'Topo' }));
    await fireEvent.press(screen.getByRole('tab', { name: 'Direct' }));
    expect(onRadio).toHaveBeenCalledWith('topo');
    expect(onTab).toHaveBeenCalledWith('direct');
    expect(screen.getByRole('tab', { name: 'Party' }).props.accessibilityState).toEqual({
      selected: true,
    });
  });
});

describe('RadioGroup, Tabs, Switch, Checkbox', () => {
  it('switch on is the foreground track, not orange; checkbox toggles', async () => {
    const onSwitch = jest.fn();
    const onCheck = jest.fn();
    await render(
      <>
        <Switch checked accessibilityLabel="Stands" onCheckedChange={onSwitch} />
        <Checkbox checked={false} accessibilityLabel="Share" onCheckedChange={onCheck} />
      </>,
    );
    expect(flat(screen.getByRole('switch', { name: 'Stands' }).props.style).backgroundColor).toBe(
      dark.colors.foreground,
    );
    await fireEvent.press(screen.getByRole('switch', { name: 'Stands' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Share' }));
    expect(onSwitch).toHaveBeenCalledWith(false);
    expect(onCheck).toHaveBeenCalledWith(true);
  });
});

describe('Sheet', () => {
  it('has a header with its title and a Close button that closes it', async () => {
    const onClose = jest.fn();
    await render(
      <Sheet visible title="Map layers" description="What the map shows" onClose={onClose}>
        <Text>Body</Text>
      </Sheet>,
    );
    expect(screen.getByRole('header', { name: 'Map layers' })).toBeTruthy();
    expect(screen.getByText('What the map shows')).toBeTruthy();
    await fireEvent.press(button(SHEET_CLOSE));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('the keyboard, on iOS and Android', () => {
  afterEach(() => jest.restoreAllMocks());

  /** The view the sheet sits in: padded by the keyboard's height on iOS (KeyboardAvoidingView). */
  const sheetFrame = () => flat(screen.getByTestId('sheet').parent?.props.style);
  const scrollProps = () =>
    screen.container.queryAll((node) => node.type === 'RCTScrollView').map((n) => n.props);

  async function sheetWithField() {
    await render(
      <Sheet
        visible
        title="Log a harvest"
        onClose={jest.fn()}
        footer={<Button label="Save" onPress={jest.fn()} />}
      >
        <TextField label="Notes" />
      </Sheet>,
    );
  }

  it('pads by the keyboard on iOS only: Android resizes the window itself', () => {
    asPhone('ios');
    expect(keyboardAvoidingBehavior()).toBe('padding');
    asPhone('android');
    expect(keyboardAvoidingBehavior()).toBeUndefined();
  });

  it('lifts a sheet, its field and its footer above the keyboard on iOS', async () => {
    asPhone('ios');
    await sheetWithField();
    expect(sheetFrame()).toHaveProperty('paddingBottom', 0);
    expect(scrollProps()).toEqual([expect.objectContaining(KEYBOARD_SCROLL_PROPS)]);
  });

  it('leaves a sheet on Android unpadded', async () => {
    asPhone('android');
    await sheetWithField();
    expect(sheetFrame()).not.toHaveProperty('paddingBottom');
  });

  it('scrolls a screen’s focused field into view above the keyboard', async () => {
    await render(
      <Screen title="Sign in">
        <TextField label="Email" />
      </Screen>,
    );
    expect(scrollProps()).toEqual([expect.objectContaining(KEYBOARD_SCROLL_PROPS)]);
  });
});

describe('the kit at 200 % text', () => {
  beforeEach(setLargeText);

  it('passes the shared audit', async () => {
    const view = await render(
      <Card>
        <CardHeader>
          <CardTitle>Club</CardTitle>
          <CardAction>
            <Badge variant="success" label="Connected" />
          </CardAction>
        </CardHeader>
        <CardContent>
          {BUTTON_VARIANTS.map((variant) => (
            <Button
              key={variant}
              variant={variant}
              label={variant}
              icon={Users}
              onPress={jest.fn()}
            />
          ))}
          <Button size="lg" label="Large" onPress={jest.fn()} />
          <Button label="Busy" loading onPress={jest.fn()} />
          <TextField label="Email" description="We send a code" />
          <TextField label="Code" error="That code didn’t work" />
          <Alert variant="info" action={<Button label="Pair" onPress={jest.fn()} />}>
            Connect your radio to chat.
          </Alert>
          <Empty icon={Users} title="Nobody here yet">
            People appear once your radio hears them.
          </Empty>
        </CardContent>
      </Card>,
    );
    expect(a11yProblems(view.container)).toEqual([]);
  });
});

describe('ListGroup (the Club tab’s settings list)', () => {
  it('heads one card plate whose rows are divided by inset hairlines, never edged themselves', async () => {
    await render(
      <ListGroup title="About" testID="group">
        <ListRow title="Privacy" chevron onPress={jest.fn()} />
        {false}
        <ListRow title="Terms" chevron onPress={jest.fn()} />
        <ListGroupBody>
          <Text>Body</Text>
        </ListGroupBody>
      </ListGroup>,
    );
    expect(screen.getByRole('header', { name: 'About' })).toBeTruthy();
    for (const name of ['Privacy', 'Terms']) {
      const row = flat(button(name).props.style);
      // 48 tall (the tap floor), no hairline or edge of its own.
      expect([row.minHeight, row.borderTopWidth, row.borderWidth]).toEqual([
        dark.control.listRow,
        undefined,
        undefined,
      ]);
    }
    // Three items (the false is dropped): a hairline between each, none above the first.
    const hairlines = screen.getAllByTestId('list-group-hairline', {
      includeHiddenElements: true,
    });
    expect(hairlines).toHaveLength(2);
    expect(flat(hairlines[0]!.props.style)).toMatchObject({
      height: UI_BORDER_WIDTH,
      backgroundColor: dark.colors.border,
    });
  });

  it('draws nothing with no rows', async () => {
    await render(
      <ListGroup title="My harvests" testID="empty">
        {null}
      </ListGroup>,
    );
    expect(screen.queryByTestId('empty')).toBeNull();
    expect(screen.queryByText('My harvests')).toBeNull();
  });
});

describe('ListGroup (the Club tab’s settings list)', () => {
  it('keeps a row’s own small control reachable for screen readers', async () => {
    const share = jest.fn();
    await render(
      <ListGroup>
        <ListRow
          title="Deer"
          detail="Private"
          action={<Button size="sm" label="Share" spoken="Share with party" onPress={share} />}
        />
      </ListGroup>,
    );
    await fireEvent.press(button('Share with party'));
    expect(share).toHaveBeenCalled();
  });
});
