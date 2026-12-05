import type { ErrorBoundaryProps } from 'expo-router';
import { RefreshCw } from 'lucide-react-native';
import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import { makeUiStyles } from '../theme';
import { Button, Empty } from '../ui';
import { crashCopy } from './copy';
import { recordError } from './errorLog';
import { reportCaughtError } from './sentry';

type Scope = Exclude<keyof typeof crashCopy.fallback, 'retry'>;

/** What shows in place of what stopped: what still runs, and one way back. */
export function ErrorFallback({ scope, onRetry }: { scope: Scope; onRetry: () => void }) {
  const styles = useStyles();
  const copy = crashCopy.fallback[scope];
  return (
    <SafeAreaView style={styles.page} testID={`error-fallback-${scope}`}>
      <Empty
        icon={RefreshCw}
        title={copy.title}
        action={<Button label={crashCopy.fallback.retry} icon={RefreshCw} onPress={onRetry} />}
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
      return <ErrorFallback scope="screens" onRetry={this.retry} />;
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
  return <ErrorFallback scope="app" onRetry={() => void retry()} />;
}

const useStyles = makeUiStyles((ui) => ({
  page: { flex: 1, justifyContent: 'center', backgroundColor: ui.colors.background },
}));
