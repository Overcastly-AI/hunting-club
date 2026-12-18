import { darkTheme, lightTheme, uiThemes } from '@huntclub/design';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Hand, Users } from 'lucide-react-native';
import { AccessibilityInfo, Platform, Text } from 'react-native';

import { expectTapTarget } from '../../test-utils/a11yAudit';
import { iconsOf } from '../../test-utils/icons';
import { renderInTheme } from '../../test-utils/themeAudit';
import { flat } from '../../test-utils/styles';
import { button } from '../../test-utils/uiParity';
import {
  Alert,
  ALERT_VARIANTS,
  Avatar,
  APP_BUTTON_SIZES,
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
  Empty,
  Separator,
  Skeleton,
  TextField,
  TONES,
} from '..';

const dark = uiThemes.dark;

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
      await renderInTheme(theme, <Button label="Send" disabled onPress={jest.fn()} />);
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

  it.each([...BUTTON_SIZES, ...APP_BUTTON_SIZES])(
    'reaches the tap-target floor at size %s, as a link too',
    async (size) => {
      await render(
        <>
          <Button size={size} icon={Users} label="Solid" onPress={jest.fn()} />
          <Button size={size} variant="link" label="Link" onPress={jest.fn()} />
        </>,
      );
      expectTapTarget(button('Solid'));
      expectTapTarget(button('Link'));
    },
  );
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
