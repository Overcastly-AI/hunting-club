// The theme choice (the account menu's Theme): a radio group that applies and keeps the theme,
// by pointer and by keyboard.
import { THEME_ATTRIBUTE, THEME_LABEL, THEME_STORAGE_KEY } from '@huntclub/design';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ThemeChoice } from '../shell/Account';

afterEach(() => {
  localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.removeAttribute(THEME_ATTRIBUTE);
});

describe('ThemeChoice', () => {
  it('is a radio group; choosing applies and keeps the theme', async () => {
    const { container } = render(<ThemeChoice />);
    const group = screen.getByRole('radiogroup', { name: THEME_LABEL });
    // A fresh browser (nothing stored) is on System: the device's theme.
    expect(within(group).getByRole('radio', { name: 'System' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(within(group).getByRole('radio', { name: 'Light' }));
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    fireEvent.click(within(group).getByRole('radio', { name: 'System' }));
    expect(document.documentElement.hasAttribute(THEME_ATTRIBUTE)).toBe(false);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('keeps a stored Dark or Light over the System default', () => {
    for (const [stored, label] of [
      ['dark', 'Dark'],
      ['light', 'Light'],
    ] as const) {
      localStorage.setItem(THEME_STORAGE_KEY, stored);
      const { unmount } = render(<ThemeChoice />);
      const group = screen.getByRole('radiogroup', { name: THEME_LABEL });
      expect(within(group).getByRole('radio', { name: label }).getAttribute('aria-checked')).toBe(
        'true',
      );
      unmount();
    }
  });
});

describe('ThemeChoice by keyboard', () => {
  it('moves the choice with the arrow keys', async () => {
    render(<ThemeChoice />);
    const radios = within(screen.getByRole('radiogroup', { name: THEME_LABEL })).getAllByRole(
      'radio',
    );
    const checked = () => radios.findIndex((r) => r.getAttribute('aria-checked') === 'true');
    const from = checked();
    act(() => radios[from]!.focus());
    fireEvent.keyDown(radios[from]!, { key: 'ArrowDown' });
    await waitFor(() => expect(checked()).toBe(from + 1));
    expect(document.activeElement).toBe(radios[from + 1]);
    fireEvent.keyDown(radios[from + 1]!, { key: 'ArrowUp' });
    await waitFor(() => expect(checked()).toBe(from));
  });
});
