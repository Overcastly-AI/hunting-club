import { uiThemes } from '@huntclub/design';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

import { nodeStyle } from '../../test-utils/styles';
import { inTheme, offThemeColors } from '../../test-utils/themeAudit';
import { confirm, DIALOG_BUTTONS, DialogHost, inform } from '..';
import { dialogs, dismissButton } from '../dialogs';

/** The Modal's Android back button (onRequestClose). */
const pressBack = async () => {
  const [modal] = screen.container.queryAll(
    (node) => typeof node.props.onRequestClose === 'function',
  );
  await act(async () => modal!.props.onRequestClose());
};

/** Closes whatever is still queued, so each test starts with no dialog. */
afterEach(() => {
  for (let open = dialogs.current(); open; open = dialogs.current()) {
    dialogs.answer(open.id, undefined);
  }
});

describe('confirm', () => {
  it.each([
    ['Delete', true],
    ['Keep', false],
  ])('resolves %s as %s and closes', async (pressed, answer) => {
    await render(<DialogHost />);
    let result: Promise<boolean> | undefined;
    await act(async () => {
      result = confirm('Delete this area?', 'It will no longer work offline.', 'Delete', {
        destructive: true,
        cancel: 'Keep',
      });
    });
    expect(screen.getByText('It will no longer work offline.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: pressed }));
    await expect(result).resolves.toBe(answer);
    expect(screen.queryByTestId('dialog')).toBeNull();
  });

  it('takes "Not now" as the way out by default, and Android back presses it', async () => {
    await render(<DialogHost />);
    let result: Promise<boolean> | undefined;
    await act(async () => {
      result = confirm('Allow location?', 'To show you on the map.', 'Continue');
    });
    expect(screen.getByRole('button', { name: DIALOG_BUTTONS.notNow })).toBeTruthy();
    await pressBack();
    await expect(result).resolves.toBe(false);
  });

  it('shows queued dialogs one at a time, oldest first', async () => {
    await render(<DialogHost />);
    let first: Promise<boolean> | undefined;
    await act(async () => {
      first = confirm('First', '', 'Yes');
      void confirm('Second', '', 'Yes');
    });
    expect(screen.queryByText('Second')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Yes' }));
    await expect(first).resolves.toBe(true);
    expect(screen.getByRole('header', { name: 'Second' })).toBeTruthy();
  });
});

describe('inform', () => {
  it('shows one OK button that closes it, as back does', async () => {
    await render(<DialogHost />);
    await act(async () => inform('Credits', 'USGS'));
    expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      DIALOG_BUTTONS.ok,
    ]);
    await fireEvent.press(screen.getByRole('button', { name: DIALOG_BUTTONS.ok }));
    expect(screen.queryByTestId('dialog')).toBeNull();

    await act(async () => inform('Again', 'Body'));
    await pressBack();
    expect(screen.queryByTestId('dialog')).toBeNull();
  });
});

describe('DialogHost for screen readers', () => {
  it('is a modal card with its title as a header and its answers as buttons', async () => {
    await render(<DialogHost />);
    await act(async () => {
      void confirm('Forget this radio?', 'Check out first.', 'Forget', { destructive: true });
    });
    const card = screen.getByTestId('dialog');
    expect(card.props.accessibilityViewIsModal).toBe(true);
    expect(within(card).getByRole('header', { name: 'Forget this radio?' })).toBeTruthy();
    // The action first, the way out last.
    expect(
      within(card)
        .getAllByRole('button')
        .map((b) => b.props.accessibilityLabel),
    ).toEqual(['Forget', DIALOG_BUTTONS.notNow]);
  });

  it('presses the way out on VoiceOver’s escape', async () => {
    await render(<DialogHost />);
    let result: Promise<boolean> | undefined;
    await act(async () => {
      result = confirm('Q', 'B', 'Yes');
    });
    await act(async () =>
      (
        screen.getByTestId('dialog').props as { onAccessibilityEscape: () => void }
      ).onAccessibilityEscape(),
    );
    await expect(result).resolves.toBe(false);
  });

  it('has no way out of a question without a cancel button', () => {
    expect(dismissButton([{ text: 'A' }, { text: 'B' }])).toBeUndefined();
    expect(dismissButton([{ text: 'OK' }])).toEqual({ text: 'OK' });
  });
});

describe('DialogHost in red light', () => {
  it('draws its card, words and destructive answer in the theme, never the phone’s look', async () => {
    const red = uiThemes.red;
    await render(await inTheme(<DialogHost />, 'red'));
    await act(async () => {
      void confirm('Delete?', 'Gone for good.', 'Delete', { destructive: true });
    });
    await screen.findByTestId('dialog');
    expect(offThemeColors(screen.container, 'red')).toEqual([]);
    expect(nodeStyle(screen.getByTestId('dialog')).backgroundColor).toBe(red.colors.card);
    expect(nodeStyle(screen.getByText('Gone for good.')).color).toBe(red.colors['card-foreground']);
    expect(nodeStyle(screen.getByRole('button', { name: 'Delete' })).backgroundColor).toBe(
      red.colors.destructive,
    );
  });
});
