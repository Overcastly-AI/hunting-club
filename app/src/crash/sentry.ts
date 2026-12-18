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

/**
 * The one user every crash report names, the same on every phone: never a person or an install.
 *
 * Native crashes (iOS signals and NSExceptions, Android JVM, NDK and ANRs) are built and sent by
 * the native SDKs, which never run the JavaScript beforeSend below: @sentry/react-native 8.38.0
 * drops function options before native init (`withoutFunctionValues`, dist/js/wrapper.js:26,
 * used at :160). Left without a user, the native SDKs fill in their random per-install ID as
 * user.id: sentry-cocoa when the event has no user at all (the RN wrapper mirrors that rule,
 * ios/RNSentry.mm:510-515), sentry-android when user.id is empty (DefaultAndroidEventProcessor,
 * not on disk). A user with a fixed id stops both. Scope users reach native through
 * Sentry.setUser: the scope patch (dist/js/scopeSync.js:58-61, applied in sdk.js:61-63) calls
 * NATIVE.setUser (wrapper.js:270-300), which sets the native scope's user on Android
 * (RNSentryModuleImpl.java:920-955) and iOS (RNSentry.mm:719-724); the native SDKs write that
 * scope into crash reports. JavaScript events still lose it in scrubEvent.
 *
 * Not provable without a real crash: that sentry-android 8.67.0 and sentry-cocoa 9.36.1 keep the
 * fixed id (their sources are not in node_modules), and a crash before onReady (the first moments
 * after launch, before the native SDK has the user) still gets the install ID, as can an Android
 * ANR or iOS watchdog report rebuilt from a scope saved before then. The SDK has no way to hand the
 * native SDK a user before it starts: neither native start reads `initialScope` or a user from the
 * options (android/src/main and ios have no reference to either), and initialScope is applied in
 * JavaScript only. Closing that gap needs a native beforeSend (docs/PLAY_DATA_SAFETY.md, TO
 * CONFIRM 2). Checked by hand before release: docs/IOS_BUILD.md, "Crash reports (Sentry)".
 */
export const CRASH_REPORT_USER = Object.freeze({ id: 'anonymous' });

/**
 * No native automatic breadcrumbs (taps, screens, app and system events): the native SDKs add them
 * without the JavaScript beforeBreadcrumb, so they would reach native crashes unscrubbed.
 * JavaScript breadcrumbs still reach them, scrubbed first: @sentry/core breadcrumbs.js:14 runs
 * beforeBreadcrumb before the scope patch (scopeSync.js:83) hands them to native. iOS reads
 * enableAutoBreadcrumbTracking (RNSentryStart.m:78 passes the options to sentry-cocoa); Android
 * reads the other five (RNSentryStart.java:201-222).
 */
const NATIVE_AUTO_BREADCRUMBS_OFF = {
  enableAutoBreadcrumbTracking: false,
  enableActivityLifecycleBreadcrumbs: false,
  enableAppLifecycleBreadcrumbs: false,
  enableSystemEventBreadcrumbs: false,
  enableAppComponentBreadcrumbs: false,
  enableUserInteractionBreadcrumbs: false,
} satisfies Sentry.ReactNativeOptions;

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
    ...NATIVE_AUTO_BREADCRUMBS_OFF,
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
    // After the native SDK has started (client.js:200-225), so the user reaches it.
    onReady: () => Sentry.setUser(CRASH_REPORT_USER),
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
