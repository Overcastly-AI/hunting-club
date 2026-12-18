// Start-up gap (2026-12-18): the splash hid once fonts loaded, before ThemeProvider had read the
// saved theme, so a red-light phone flashed the dark default and an unthemed status bar.
import { render, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import * as SplashScreen from 'expo-splash-screen';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

import { AppStack } from '../../app/_layout';
import { DatabaseGate, RootErrorBoundary } from '../../crash/ErrorBoundary';
import * as appState from '../../db/appState';
import { DatabaseNewerThanAppError, migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { statusBarStyleOf, ThemeProvider, useUiTheme } from '../../theme';

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
  hideAsync: jest.fn(() => Promise.resolve()),
}));
// The root layout (for its stack) brings the app's map and Bluetooth stacks in with it.
jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);
jest.mock(
  '../../storage/documents',
  () => jest.requireActual('../../test-utils/memoryDocuments').memoryDocumentsModule,
);

const hideAsync = jest.mocked(SplashScreen.hideAsync);

beforeEach(() => {
  hideAsync.mockReset();
  hideAsync.mockResolvedValue();
});
afterEach(() => jest.restoreAllMocks());

/** FirstScreen's text: its theme's name and status bar style. */
const FIRST_SCREEN = /^\w+:\w+$/;
/** The theme the first screen is drawn in, and the status bar style that goes with it. */
function FirstScreen() {
  const ui = useUiTheme();
  return <Text>{`${ui.name}:${statusBarStyleOf(ui)}`}</Text>;
}

/** A database whose saved theme is red light, and loads only when the returned call is made. */
async function savedRedThemeLoadingSlowly() {
  const db = createTestDatabase();
  await migrate(db, migrations);
  await appState.saveThemePreference(db, 'red');
  const load = appState.loadThemePreference;
  let release = () => {};
  const loaded = new Promise<void>((resolve) => (release = resolve));
  jest.spyOn(appState, 'loadThemePreference').mockImplementation(async (from) => {
    await loaded;
    return load(from);
  });
  return { db, release };
}

/** What FirstScreen showed each time the splash was hidden. */
function firstScreenAtHide() {
  const seen: (string | undefined)[] = [];
  hideAsync.mockImplementation(() => {
    seen.push(screen.queryByText(FIRST_SCREEN)?.props.children as string | undefined);
    return Promise.resolve();
  });
  return seen;
}

describe('the launch splash', () => {
  it('stays up until the saved theme loads, so the first frame is already in it', async () => {
    const { db, release } = await savedRedThemeLoadingSlowly();
    const seenAtHide = firstScreenAtHide();
    await renderRouter(
      {
        _layout: () => (
          <ThemeProvider db={db}>
            <AppStack />
          </ThemeProvider>
        ),
        index: FirstScreen,
        // The routes the root stack configures, so it draws as in the app.
        board: () => null,
        'check-in': () => null,
      },
      { initialUrl: '/' },
    );
    expect(hideAsync).not.toHaveBeenCalled();
    expect(screen.queryByText(FIRST_SCREEN)).toBeNull();

    release();
    expect(await screen.findByText('red:dark')).toBeTruthy();
    expect(seenAtHide).toEqual(['red:dark']);
  });

  it('hides for the screens that stand in for the app when it cannot start', async () => {
    await render(<RootErrorBoundary error={new Error('provider failed')} retry={jest.fn()} />);
    expect(hideAsync).toHaveBeenCalledTimes(1);

    function NewerDatabase(): ReactNode {
      throw new DatabaseNewerThanAppError(99, 1);
    }
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(
      <DatabaseGate>
        <NewerDatabase />
      </DatabaseGate>,
    );
    expect(screen.getByTestId('update-app')).toBeTruthy();
    expect(hideAsync).toHaveBeenCalledTimes(2);
  });
});
