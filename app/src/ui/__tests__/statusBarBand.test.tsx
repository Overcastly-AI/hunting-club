// The band behind the phone's status bar (ui.statusBarBand): ember in red light over every screen
// and every Modal, exactly the top inset tall; nothing in the other themes.
import { uiThemes, type ThemeName } from '@huntclub/design';
import { act, render, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import type { ReactElement } from 'react';
import { Text } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import { AppStack } from '../../app/_layout';
import { AlertScreen } from '../../safety/components/AlertScreen';
import { nodeStyle } from '../../test-utils/styles';
import { ThemeOverride } from '../../theme';
import { DialogHost, inform, Sheet } from '..';
import { dialogs } from '../dialogs';

// The root layout (for its stack) brings the app's map and Bluetooth stack in with it.
jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);

/** A notched phone's top inset (the status bar's height on it). */
const TOP_INSET = 47;

const THEMES = Object.keys(uiThemes) as ThemeName[];

/** `ui` in theme `name`, on a phone whose status bar is TOP_INSET tall. */
function onPhone(name: ThemeName, ui: ReactElement, top = TOP_INSET) {
  const metrics = initialWindowMetrics!;
  return (
    <SafeAreaProvider initialMetrics={{ ...metrics, insets: { ...metrics.insets, top } }}>
      <ThemeOverride name={name}>{ui}</ThemeOverride>
    </SafeAreaProvider>
  );
}

/** Every band drawn, and that each is the band: pinned to the top, TOP_INSET tall, ember. */
function bands() {
  const drawn = screen.queryAllByTestId('status-bar-band', { includeHiddenElements: true });
  for (const band of drawn) {
    expect(nodeStyle(band)).toMatchObject({
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: TOP_INSET,
      backgroundColor: uiThemes.red.statusBarBand,
    });
    expect(band.props.pointerEvents).toBe('none');
  }
  return drawn;
}

afterEach(() => {
  for (let open = dialogs.current(); open; open = dialogs.current()) {
    dialogs.answer(open.id, undefined);
  }
});

describe('AppStack', () => {
  async function renderStack(name: ThemeName) {
    await renderRouter(
      {
        _layout: () => onPhone(name, <AppStack />),
        index: () => <Text>Map screen</Text>,
        // The stack's own screen options name these two.
        board: () => null,
        'check-in': () => null,
      },
      { initialUrl: '/' },
    );
    await screen.findByText('Map screen');
  }

  it('paints the band over every screen in red light, the top inset tall', async () => {
    await renderStack('red');
    expect(bands()).toHaveLength(1);
  });

  it.each(THEMES.filter((name) => uiThemes[name].statusBarBand === null))(
    'paints no band in the %s theme',
    async (name) => {
      await renderStack(name);
      expect(bands()).toHaveLength(0);
    },
  );
});

describe('the Modals', () => {
  it('Sheet paints the band over its own window in red light', async () => {
    await render(
      onPhone(
        'red',
        <Sheet visible title="Map layers" onClose={() => undefined}>
          <Text>Layers</Text>
        </Sheet>,
      ),
    );
    expect(bands()).toHaveLength(1);
  });

  it('AlertScreen paints the band in red light', async () => {
    await render(
      onPhone(
        'red',
        <AlertScreen visible announceKey="a" title="Overdue" detail="Sam is overdue">
          <Text>Answer</Text>
        </AlertScreen>,
      ),
    );
    expect(bands()).toHaveLength(1);
  });

  it('the dialog paints the band in red light', async () => {
    await render(onPhone('red', <DialogHost />));
    await act(async () => {
      inform('Saved', 'The stand is on the map.');
    });
    expect(screen.getByTestId('dialog')).toBeTruthy();
    expect(bands()).toHaveLength(1);
  });

  it('Sheet paints no band in the field theme, nor on a phone with no top inset', async () => {
    const sheet = (
      <Sheet visible title="Map layers" onClose={() => undefined}>
        <Text>Layers</Text>
      </Sheet>
    );
    await render(onPhone('dark', sheet));
    expect(bands()).toHaveLength(0);
    await render(onPhone('red', sheet, 0));
    expect(bands()).toHaveLength(0);
  });
});
