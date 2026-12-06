import type { ErrorBoundaryProps } from 'expo-router';
import { RefreshCw, Share2 } from 'lucide-react-native';
import { Component, useEffect, useMemo, type ErrorInfo, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { makeUiStyles, spacing as space, uiText } from '../theme';
import { Button, Empty } from '../ui';
import { crashCopy } from './copy';
import { errorCodeOf, recordError } from './errorLog';
import { reportCaughtError } from './sentry';
import { shareErrorLog } from './shareErrorLog';

type Scope = Exclude<keyof typeof crashCopy.fallback, 'retry' | 'code'>;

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

/** Records a caught React error: the on-phone log, and Sentry when it is on. */
function recordCaught(error: unknown, componentStack?: string | null): void {
  recordError(error, { fatal: false, componentStack });
  reportCaughtError(error, componentStack);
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
