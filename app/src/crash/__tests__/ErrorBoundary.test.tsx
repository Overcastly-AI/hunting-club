import { fireEvent, render, screen } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { useEffect, type ReactNode } from 'react';
import { Text } from 'react-native';

import { errorAt, MAP_FRAME, mockShare, sharedText } from '../../test-utils/crashFixtures';
import { fakeSentry } from '../../test-utils/fakeSentry';
import { memoryDocuments } from '../../test-utils/memoryDocuments';
import { crashCopy } from '../copy';
import { RootErrorBoundary, ScreensErrorBoundary } from '../ErrorBoundary';
import { errorCodeOf, readErrorLog } from '../errorLog';

jest.mock(
  '../../storage/documents',
  () => jest.requireActual('../../test-utils/memoryDocuments').memoryDocumentsModule,
);

/** Stands in for SQLiteProvider and the radio: what must not be torn down by a screen's error. */
function Provider({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => onClose, [onClose]);
  return children;
}

let broken = true;
function MapScreen() {
  if (broken) throw new Error('map failed at 44.97781,-93.26501');
  return <Text>Map</Text>;
}

beforeEach(() => {
  broken = true;
  memoryDocuments.reset();
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('ScreensErrorBoundary', () => {
  it('keeps the providers above it mounted when a screen fails, and reopens the screens', async () => {
    const close = jest.fn();
    await render(
      <Provider onClose={close}>
        <ScreensErrorBoundary>
          <MapScreen />
        </ScreensErrorBoundary>
      </Provider>,
    );

    expect(screen.getByText(crashCopy.fallback.screens.title)).toBeTruthy();
    expect(close).not.toHaveBeenCalled();
    const [entry] = readErrorLog();
    expect(entry).toMatchObject({ fatal: false, message: 'map failed at [coord],[coord]' });
    expect(entry?.componentStack).toContain('MapScreen');

    broken = false;
    await fireEvent.press(screen.getByRole('button', { name: crashCopy.fallback.retry }));
    expect(screen.getByText('Map')).toBeTruthy();
    expect(close).not.toHaveBeenCalled();
  });

  it('without it, a screen error tears the whole tree down (the database closed in the crash)', async () => {
    const close = jest.fn();
    broken = false;
    const tree = () => (
      <Provider onClose={close}>
        <MapScreen />
      </Provider>
    );
    const { rerender } = await render(tree());
    broken = true;
    await expect(rerender(tree())).rejects.toThrow('map failed');
    expect(close).toHaveBeenCalled();
  });

  it('sends nothing to Sentry while crash reporting is off', async () => {
    await render(
      <ScreensErrorBoundary>
        <MapScreen />
      </ScreensErrorBoundary>,
    );
    expect(fakeSentry.captureException).not.toHaveBeenCalled();
  });
});

describe('RootErrorBoundary', () => {
  it('logs the error and offers to reopen the app', async () => {
    const retry = jest.fn(() => Promise.resolve());
    await render(<RootErrorBoundary error={new Error('provider failed')} retry={retry} />);
    expect(screen.getByText(crashCopy.fallback.app.title)).toBeTruthy();
    expect(readErrorLog()[0]).toMatchObject({ fatal: false, message: 'provider failed' });
    await fireEvent.press(screen.getByRole('button', { name: crashCopy.fallback.retry }));
    expect(retry).toHaveBeenCalled();
  });
});

function Throws({ error }: { error: Error }): ReactNode {
  throw error;
}

/** Each crash screen, drawn for `error`. */
const BOUNDARIES = {
  screens: (error: Error) =>
    render(
      <ScreensErrorBoundary>
        <Throws error={error} />
      </ScreensErrorBoundary>,
    ),
  app: (error: Error) =>
    render(<RootErrorBoundary error={error} retry={() => Promise.resolve()} />),
};

describe.each(Object.entries(BOUNDARIES))('the %s crash screen', (_scope, draw) => {
  it('shows the error code and shares the scrubbed error log', async () => {
    const share = mockShare();
    const error = errorAt(MAP_FRAME);
    await draw(error);
    const code = errorCodeOf(error);
    expect(screen.getByText(crashCopy.fallback.code(code))).toBeTruthy();
    expect(screen.getByRole('button', { name: crashCopy.fallback.retry })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: crashCopy.errorLog.share }));
    const text = sharedText(share);
    expect(text).toContain(code);
    expect(text).toContain('TypeError: map failed at [coord],[coord]');
    expect(text).not.toContain('44.97781');
  });
});

describe("when a provider fails (expo-router draws the root layout's ErrorBoundary)", () => {
  /** Stands in for SQLiteProvider or ThemeProvider failing: nothing below it ever draws. */
  function BrokenProvider(_props: { children: ReactNode }): ReactNode {
    throw errorAt(MAP_FRAME, { message: 'database failed to open' });
  }

  it('still shows the code and shares the log, with no provider above it', async () => {
    const share = mockShare();
    await renderRouter(
      {
        _layout: {
          default: () => (
            <BrokenProvider>
              <Slot />
            </BrokenProvider>
          ),
          ErrorBoundary: RootErrorBoundary,
        },
        index: () => <Text>Map</Text>,
      },
      { initialUrl: '/' },
    );

    expect(screen.getByText(crashCopy.fallback.app.title)).toBeTruthy();
    const code = errorCodeOf(errorAt(MAP_FRAME));
    expect(screen.getByText(crashCopy.fallback.code(code))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: crashCopy.errorLog.share }));
    expect(sharedText(share)).toContain(`${code}\nTypeError: database failed to open`);
  });
});
