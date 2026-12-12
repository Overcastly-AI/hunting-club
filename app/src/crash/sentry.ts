import * as Sentry from '@sentry/react-native';
import { APP_ID } from '@huntclub/shared/app';
import Constants from 'expo-constants';

import { loadCrashReportsEnabled, saveCrashReportsEnabled } from './preference';
import { scrubBreadcrumb, scrubEvent } from './scrub';

/**
 * Crash reports to Sentry (owner approved, 2026-12-05). Crash reports only: no tracing, replay,
 * screenshots, sessions or PII, and every event and breadcrumb goes through ./scrub. Off entirely
 * when the build has no DSN (dev, tests and CI) or the hunter turned off "Send crash reports".
 */

/** The DSN baked in at build time (EAS secret EXPO_PUBLIC_SENTRY_DSN), or undefined. */
export function sentryDsn(): string | undefined {
  // Expo types process.env loosely: read the inlined value as unknown and narrow it.
  const dsn: unknown = process.env.EXPO_PUBLIC_SENTRY_DSN;
  return (typeof dsn === 'string' ? dsn.trim() : '') || undefined;
}

/** True when this build can send crash reports (it has a DSN). */
export function crashReportingAvailable(): boolean {
  return sentryDsn() !== undefined;
}

/** This build's version and build number, as the stores and Sentry name them. */
export function appBuild(): { version: string; build: string } {
  // expo-constants types nativeBuildVersion through an any-valued record: narrow it.
  const build: unknown = Constants.nativeBuildVersion;
  return {
    version: Constants.expoConfig?.version ?? '0.0.0',
    build: typeof build === 'string' || typeof build === 'number' ? String(build) : '0',
  };
}

/** Sentry's options: crash reports only, scrubbed, tagged with this release. */
export function sentryOptions(dsn: string): Sentry.ReactNativeOptions {
  const { version, build } = appBuild();
  return {
    dsn,
    // The same release and dist the native SDK and the source-map upload use.
    release: `${APP_ID}@${version}+${build}`,
    dist: build,
    environment: __DEV__ ? 'development' : 'production',
    sendDefaultPii: false,
    // Crash reports only: no performance tracing, profiling, replay, logs or session pings.
    tracesSampleRate: 0,
    profilesSampleRate: 0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    enableLogs: false,
    enableAutoSessionTracking: false,
    enableAutoPerformanceTracing: false,
    enableAppStartTracking: false,
    enableNativeFramesTracking: false,
    enableStallTracking: false,
    enableUserInteractionTracing: false,
    enableCaptureFailedRequests: false,
    // Nothing of the screen: the map shows where people are.
    attachScreenshot: false,
    attachViewHierarchy: false,
    // Native crash handlers on (iOS NSException reasons and signals, Android JVM and NDK).
    enableNative: true,
    enableNativeCrashHandling: true,
    // No network breadcrumbs (their URLs carry ids and tokens), native or JavaScript.
    enableNetworkBreadcrumbs: false,
    enableNetworkEventBreadcrumbs: false,
    integrations: (defaults) => [
      ...defaults.filter((integration) => integration.name !== 'Breadcrumbs'),
      Sentry.breadcrumbsIntegration({
        console: false,
        fetch: false,
        xhr: false,
        dom: false,
        history: false,
        sentry: true,
      }),
    ],
    beforeBreadcrumb: scrubBreadcrumb,
    beforeSend: scrubEvent,
  };
}

let started = false;

/**
 * Starts crash reporting if this build has a DSN and the hunter allows it. Call once at launch,
 * before the first screen. Returns whether it is running.
 */
export function startCrashReporting({
  dsn = sentryDsn(),
  enabled = loadCrashReportsEnabled(),
}: { dsn?: string; enabled?: boolean } = {}): boolean {
  if (started || !dsn || !enabled) return started;
  Sentry.init(sentryOptions(dsn));
  started = true;
  return true;
}

/** The Settings toggle: saves the choice, then starts or stops crash reporting. */
export async function setCrashReportsEnabled(enabled: boolean): Promise<void> {
  saveCrashReportsEnabled(enabled);
  if (enabled) {
    startCrashReporting({ enabled });
  } else if (started) {
    started = false;
    await Sentry.close();
  }
}

/** A React error a boundary caught (the app kept running): sent only if reporting is on. */
export function reportCaughtError(error: unknown, componentStack?: string | null): void {
  if (!started) return;
  Sentry.captureException(error, {
    contexts: componentStack ? { react: { componentStack } } : undefined,
  });
}

/** For tests only. */
export function resetCrashReportingForTests(): void {
  started = false;
}
