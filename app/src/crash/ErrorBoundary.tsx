import type { ErrorBoundaryProps } from 'expo-router';
import { Download, RefreshCw, Share2 } from 'lucide-react-native';
import { Component, useEffect, useMemo, type ErrorInfo, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DatabaseNewerThanAppError } from '../db/migrate';
import { useHideSplashOnceDrawn } from '../startup/splash';
import { makeUiStyles, spacing as space, uiText } from '../theme';
import { Button, Empty } from '../ui';
import { crashCopy } from './copy';
import { errorCodeOf } from './errorLog';
import { recordCaught } from './recordCaught';
import { shareErrorLog } from './shareErrorLog';

type Scope = Exclude<keyof typeof crashCopy.fallback, 'retry' | 'code' | 'update'>;

/**
 * What shows in place of what stopped: what still runs, a short code to read out to us, one way
 * back, and the error log to send. Uses no provider (they may be what failed): the theme's
 * fallback, and the log file, not the database.
 */
export function ErrorFallback({
  scope,
  error,
  onRetry,
}: {
  scope: Scope;
  error: unknown;
  onRetry: () => void;
}) {
  const styles = useStyles();
  // It may stand in for the app before its first screen: the splash must not hide it.
  useHideSplashOnceDrawn();
  const copy = crashCopy.fallback[scope];
  const code = useMemo(() => errorCodeOf(error), [error]);
  return (
    <SafeAreaView style={styles.page} testID={`error-fallback-${scope}`}>
      <Empty
        icon={RefreshCw}
        title={copy.title}
        action={
          <>
            <Text selectable style={styles.code}>
              {crashCopy.fallback.code(code)}
            </Text>
            <View style={styles.actions}>
              <Button label={crashCopy.fallback.retry} icon={RefreshCw} onPress={onRetry} />
              <Button
                variant="outline"
                label={crashCopy.errorLog.share}
                icon={Share2}
                onPress={() => shareErrorLog()}
              />
            </View>
          </>
        }
      >
        {copy.body}
      </Empty>
    </SafeAreaView>
  );
}

/**
 * Catches an error while drawing the screens (the navigator and every route), inside the app's
 * providers. Without it React removes the whole app on any render error (React 18+), which closes
 * the database and drops the radio link, and React Native then aborts the app: the 0.1.0 (4)
 * TestFlight crash. Here only the screens are replaced; the database, radio link, check-in and
 * location sharing keep running, and Reopen draws the screens again.
 */
export class ScreensErrorBoundary extends Component<{ children: ReactNode }, { error?: unknown }> {
  state: { error?: unknown } = {};

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error('Unknown error') };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    recordCaught(error, info.componentStack);
  }

  retry = () => this.setState({ error: undefined });

  render() {
    if (this.state.error !== undefined) {
      return <ErrorFallback scope="screens" error={this.state.error} onRetry={this.retry} />;
    }
    return this.props.children;
  }
}

/**
 * In place of the whole app when the phone's saved data comes from a newer app (the migrations
 * refuse it): a calm ask to update, nothing to retry (it would only stop again). Uses no provider:
 * the database is what could not open.
 */
function UpdateAppFallback() {
  const styles = useStyles();
  // The app never draws its screens behind it: the splash must not hide it.
  useHideSplashOnceDrawn();
  return (
    <SafeAreaView style={styles.page} testID="update-app">
      <Empty icon={Download} title={crashCopy.fallback.update.title}>
        {crashCopy.fallback.update.body}
      </Empty>
    </SafeAreaView>
  );
}

/**
 * Around the app's database (SQLiteProvider, which throws what opening it threw): a database
 * newer than this app shows UpdateAppFallback; any other error goes on to the boundary above
 * (RootErrorBoundary), as before. A boundary rather than SQLiteProvider's onError, which it calls
 * while drawing, where the screen cannot be swapped.
 */
export class DatabaseGate extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};

  static getDerivedStateFromError(error: unknown) {
    // Named by its type only when it is not an Error: its words could hold anything.
    return { error: error instanceof Error ? error : new Error(`Thrown: ${typeof error}`) };
  }

  render() {
    const { error } = this.state;
    if (error instanceof DatabaseNewerThanAppError) return <UpdateAppFallback />;
    // Not ours: handed on to the boundary above, which logs it and offers Reopen.
    if (error !== undefined) throw error;
    return this.props.children;
  }
}

/**
 * expo-router's error boundary for the root layout: the last resort for an error in the app's
 * providers themselves (outside ScreensErrorBoundary). The app stays open; Reopen starts the
 * providers again.
 */
export function RootErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    recordCaught(error);
  }, [error]);
  return <ErrorFallback scope="app" error={error} onRetry={() => void retry()} />;
}

const useStyles = makeUiStyles((ui) => ({
  page: { flex: 1, justifyContent: 'center', backgroundColor: ui.colors.background },
  code: { ...uiText('body'), color: ui.colors['muted-foreground'], textAlign: 'center' },
  // Wraps to two rows on a narrow phone; the gap keeps each 48 px hit area clear of the other.
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[3] },
}));
