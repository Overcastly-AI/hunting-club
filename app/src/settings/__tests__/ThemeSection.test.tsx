import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { lightTheme, redTheme, textScaleFor } from '@huntclub/design';
import { loadThemePreference } from '../../db/appState';
import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { a11yProblems, setPhoneTextAt100 } from '../../test-utils/a11yAudit';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { inTheme } from '../../test-utils/themeAudit';
import { ThemeProvider, useTheme } from '../../theme';
import { TextSizeSection } from '../TextSizeSection';
import { ThemeSection } from '../ThemeSection';

/** Which theme the screens are drawn in. */
function Current() {
  const theme = useTheme();
  return (
    <Text>
      {theme === lightTheme ? 'drawn light' : theme === redTheme ? 'drawn red' : 'drawn dark'}
    </Text>
  );
}

describe('Settings → Theme', () => {
  const choice = (label: string) => screen.getByRole('radio', { name: new RegExp(`^${label}`) });

  it('offers System, Dark, Light and Red light, shows the choice and saves it', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    const view = await render(
      <ThemeProvider db={db}>
        <ThemeSection />
        <Current />
      </ThemeProvider>,
    );
    expect(await screen.findByText('Theme')).toBeTruthy();
    expect(screen.getAllByRole('radio').map((r) => r.props.accessibilityLabel)).toEqual([
      'System. Follows your phone’s light or dark setting.',
      'Dark',
      'Light',
      'Red light. Deep red on black, to keep your night vision before dawn.',
    ]);
    expect(choice('System').props.accessibilityState).toMatchObject({ selected: true });
    expect(a11yProblems(view.container)).toEqual([]);

    await fireEvent.press(choice('Dark'));
    expect(screen.getByText('drawn dark')).toBeTruthy();

    await fireEvent.press(choice('Light'));
    expect(choice('Light').props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByText('drawn light')).toBeTruthy();
    expect(await loadThemePreference(db)).toBe('light');

    await fireEvent.press(choice('Red light'));
    expect(screen.getByText('drawn red')).toBeTruthy();
    expect(await loadThemePreference(db)).toBe('red');
  });
});

describe('Settings at the app’s own 200 % Text size, the phone at 100 %', () => {
  it('keeps every word of Theme and Text size whole, every tap 48 px, in red light too', async () => {
    setPhoneTextAt100();
    const { factor } = textScaleFor('200', 1);
    for (const theme of ['dark', 'red'] as const) {
      const view = await render(
        await inTheme(
          <>
            <ThemeSection />
            <TextSizeSection />
          </>,
          theme,
          '200',
        ),
      );
      expect(await screen.findByText('Text size')).toBeTruthy();
      expect(a11yProblems(view.container, { textFactor: factor })).toEqual([]);
      await view.unmount();
    }
  });
});
