// The app's UI kit: choices (RadioGroup, Tabs, Switch, Checkbox), Sheet, the keyboard on iOS and
// Android, the kit at 200 % text and ListGroup.
import { darkTheme, lightTheme, UI_BORDER_WIDTH, uiThemes } from '@huntclub/design';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Users } from 'lucide-react-native';
import { Text } from 'react-native';

import { a11yProblems, setLargeText } from '../../test-utils/a11yAudit';
import { renderInTheme } from '../../test-utils/themeAudit';
import { flat } from '../../test-utils/styles';
import { button } from '../../test-utils/uiParity';
import { asPhone } from '../../test-utils/platform';
import { Screen } from '../../components/Screen';
import {
  Alert,
  Badge,
  Button,
  BUTTON_VARIANTS,
  Card,
  CardAction,
  CardContent,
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
  Sheet,
  SHEET_CLOSE,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  TextField,
} from '..';

const dark = uiThemes.dark;

describe('RadioGroup, Tabs, Switch, Checkbox', () => {
  it.each([darkTheme, lightTheme])(
    'a disabled radio row is muted words, never faded ($colorScheme)',
    async (theme) => {
      await renderInTheme(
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
