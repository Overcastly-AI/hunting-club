import { act, render, screen } from '@testing-library/react-native';
import { Appearance, Dimensions, Text } from 'react-native';

import { darkTheme, lightTheme, redTheme, textScaleFor, themes } from '@huntclub/design';
import {
  loadTextSize,
  loadThemePreference,
  saveTextSize,
  saveThemePreference,
} from '../../db/appState';
import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import {
  makeUiStyles,
  ThemeProvider,
  uiText,
  uiThemes,
  useTextScale,
  useTextSizePreference,
  useTheme,
  useThemePreference,
  useUiTheme,
  type AppThemePreference,
  type TextSizePreference,
} from '..';

/** What the phone reports as its appearance (iOS Appearance, Android dark theme). */
let mockSystemScheme: 'light' | 'dark' | null = 'dark';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockSystemScheme,
}));
beforeEach(() => {
  mockSystemScheme = 'dark';
});

async function migratedDb() {
  const db = createTestDatabase();
  await migrate(db, migrations);
  return db;
}

/** The latest setPreference the probe saw (the test presses it like the Settings control). */
const choices: ((p: AppThemePreference) => Promise<void>)[] = [];
const setPreference = (p: AppThemePreference) => choices[choices.length - 1]!(p);
function Probe() {
  const theme = useTheme();
  const choice = useThemePreference();
  choices.push(choice.setPreference);
  return <Text>{`${choice.preference}:${theme.colorScheme}:${theme.colors.plate}`}</Text>;
}

describe('ThemeProvider', () => {
  it('starts on System and follows the phone appearance', async () => {
    const db = await migratedDb();
    mockSystemScheme = 'light';
    await render(
      <ThemeProvider db={db}>
        <Probe />
      </ThemeProvider>,
    );
    expect(await screen.findByText(`system:light:${lightTheme.colors.plate}`)).toBeTruthy();
  });

  it('uses the colours from @huntclub/design, not copies', async () => {
    const db = await migratedDb();
    const seen: unknown[] = [];
    function Grab() {
      seen.push(useTheme());
      return null;
    }
    await render(
      <ThemeProvider db={db}>
        <Grab />
      </ThemeProvider>,
    );
    expect(seen[seen.length - 1]).toBe(themes.dark);
  });
});

describe('ThemeProvider', () => {
  it('saves a choice on the phone and loads it on the next launch', async () => {
    const db = await migratedDb();
    const first = await render(
      <ThemeProvider db={db}>
        <Probe />
      </ThemeProvider>,
    );
    await screen.findByText(`system:dark:${darkTheme.colors.plate}`);

    await act(() => setPreference('light'));
    expect(screen.getByText(`light:light:${lightTheme.colors.plate}`)).toBeTruthy();
    expect(await loadThemePreference(db)).toBe('light');

    await first.unmount();
    mockSystemScheme = 'dark';
    await render(
      <ThemeProvider db={db}>
        <Probe />
      </ThemeProvider>,
    );
    expect(await screen.findByText(`light:light:${lightTheme.colors.plate}`)).toBeTruthy();
  });

  it('a forced Dark ignores a light phone', async () => {
    const db = await migratedDb();
    await saveThemePreference(db, 'dark');
    mockSystemScheme = 'light';
    await render(
      <ThemeProvider db={db}>
        <Probe />
      </ThemeProvider>,
    );
    expect(await screen.findByText(`dark:dark:${darkTheme.colors.plate}`)).toBeTruthy();
  });
});

describe('red light', () => {
  it('draws every screen in red light once chosen, whatever the phone says', async () => {
    const db = await migratedDb();
    await saveThemePreference(db, 'red');
    mockSystemScheme = 'light';
    const seen: unknown[] = [];
    function Grab() {
      seen.push(useUiTheme());
      return null;
    }
    await render(
      <ThemeProvider db={db}>
        <Probe />
        <Grab />
      </ThemeProvider>,
    );
    expect(await screen.findByText(`red:dark:${redTheme.colors.plate}`)).toBeTruthy();
    expect(seen[seen.length - 1]).toBe(uiThemes.red);
  });

  it('asks the phone to draw its own parts (the keyboard) dark, and hands it back after', async () => {
    const setScheme = jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
    const db = await migratedDb();
    await saveThemePreference(db, 'red');
    mockSystemScheme = 'light';
    await render(
      <ThemeProvider db={db}>
        <Probe />
      </ThemeProvider>,
    );
    await screen.findByText(`red:dark:${redTheme.colors.plate}`);
    expect(setScheme.mock.calls).toEqual([['dark']]);

    await act(() => setPreference('system'));
    expect(screen.getByText(`system:light:${lightTheme.colors.plate}`)).toBeTruthy();
    expect(setScheme).toHaveBeenLastCalledWith('unspecified');
    setScheme.mockRestore();
  });
});

const textSizes: ((size: TextSizePreference) => Promise<void>)[] = [];
const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors.foreground },
  box: { minHeight: ui.control.listRow },
}));
function Sized() {
  const styles = useStyles();
  const { scale, maxMultiplier } = useTextScale();
  const ui = useUiTheme();
  textSizes.push(useTextSizePreference().setTextSize);
  return (
    <Text>
      {[
        styles.body.fontSize,
        styles.body.lineHeight,
        styles.box.minHeight,
        ui.text.body.size,
        scale,
        maxMultiplier,
      ].join(' ')}
    </Text>
  );
}
const body = uiThemes.dark.text.body;
const row = uiThemes.dark.control.listRow;
/** What Sized shows at a choice, at the test phone's own text size. */
const shown = (size: TextSizePreference) => {
  const { factor, scale, maxMultiplier } = textScaleFor(size, Dimensions.get('window').fontScale);
  const type = body.size * factor;
  return `${type} ${body.lineHeight * factor} ${row} ${type} ${scale} ${maxMultiplier}`;
};

describe('Text size', () => {
  it('follows the phone until the hunter picks a size, then draws every style at it', async () => {
    const db = await migratedDb();
    await render(
      <ThemeProvider db={db}>
        <Sized />
      </ThemeProvider>,
    );
    expect(await screen.findByText(shown('phone'))).toBeTruthy();

    await act(() => textSizes[textSizes.length - 1]!('200'));
    // The type at 200% (its scale), the same rows: they grow with their text (a min height).
    expect(screen.getByText(shown('200'))).toBeTruthy();
    expect(shown('200')).toMatch(/ 48 .* 2 /);
    expect(await loadTextSize(db)).toBe('200');
  });

  it('loads the saved size on the next launch', async () => {
    const db = await migratedDb();
    await saveTextSize(db, '150');
    await render(
      <ThemeProvider db={db}>
        <Sized />
      </ThemeProvider>,
    );
    expect(await screen.findByText(shown('150'))).toBeTruthy();
  });
});

describe('useTheme outside a provider', () => {
  it('is the dark theme', async () => {
    function Name() {
      return <Text>{useTheme().colorScheme}</Text>;
    }
    await render(<Name />);
    expect(screen.getByText('dark')).toBeTruthy();
  });
});

describe('makeUiStyles', () => {
  const useStyles = makeUiStyles((ui) => ({ box: { backgroundColor: ui.colors.card } }));

  it('builds each theme once and switches with the theme', async () => {
    const db = await migratedDb();
    const seen: object[] = [];
    function Box() {
      const styles = useStyles();
      seen.push(styles);
      return <Text>{String(styles.box.backgroundColor)}</Text>;
    }
    const view = await render(
      <ThemeProvider db={db}>
        <Box />
        <Probe />
      </ThemeProvider>,
    );
    expect(await screen.findByText(uiThemes.dark.colors.card)).toBeTruthy();
    await view.rerender(
      <ThemeProvider db={db}>
        <Box />
        <Probe />
      </ThemeProvider>,
    );
    // Same theme: the same StyleSheet object, not a rebuilt one.
    expect(seen[seen.length - 1]).toBe(seen[0]);

    await act(() => setPreference('light'));
    expect(uiThemes.light.colors.card).not.toBe(uiThemes.dark.colors.card);
    expect(screen.getByText(uiThemes.light.colors.card)).toBeTruthy();
  });
});
