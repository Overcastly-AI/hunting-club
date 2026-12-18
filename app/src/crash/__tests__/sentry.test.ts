import { fakeSentry } from '../../test-utils/fakeSentry';
import { memoryDocuments } from '../../test-utils/memoryDocuments';
import { loadCrashReportsEnabled } from '../preference';
import { scrubBreadcrumb, scrubEvent } from '../scrub';
import {
  CRASH_REPORT_USER,
  reportCaughtError,
  resetCrashReportingForTests,
  sentryDsn,
  sentryOptions,
  setCrashReportsEnabled,
  startCrashReporting,
} from '../sentry';

jest.mock(
  '../../storage/documents',
  () => jest.requireActual('../../test-utils/memoryDocuments').memoryDocumentsModule,
);

const DSN = 'https://public@o0.ingest.sentry.io/0';

beforeEach(() => {
  jest.clearAllMocks();
  memoryDocuments.reset();
  resetCrashReportingForTests();
  delete process.env.EXPO_PUBLIC_SENTRY_DSN;
});

describe('startCrashReporting', () => {
  it('is off without a DSN (dev, tests, CI)', () => {
    expect(sentryDsn()).toBeUndefined();
    expect(startCrashReporting()).toBe(false);
    expect(fakeSentry.init).not.toHaveBeenCalled();
  });

  it('treats a blank DSN as none', () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = '  ';
    expect(startCrashReporting()).toBe(false);
    expect(fakeSentry.init).not.toHaveBeenCalled();
  });

  it('starts once with a DSN, on by default', () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = DSN;
    expect(loadCrashReportsEnabled()).toBe(true);
    expect(startCrashReporting()).toBe(true);
    expect(startCrashReporting()).toBe(true);
    expect(fakeSentry.init).toHaveBeenCalledTimes(1);
    expect(fakeSentry.init).toHaveBeenCalledWith(expect.objectContaining({ dsn: DSN }));
  });

  it('respects "Send crash reports" turned off', async () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = DSN;
    await setCrashReportsEnabled(false);
    expect(loadCrashReportsEnabled()).toBe(false);
    expect(startCrashReporting()).toBe(false);
    expect(fakeSentry.init).not.toHaveBeenCalled();
  });
});

describe('setCrashReportsEnabled', () => {
  it('stops Sentry when turned off and starts it again when turned on', async () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = DSN;
    startCrashReporting();
    await setCrashReportsEnabled(false);
    expect(fakeSentry.close).toHaveBeenCalledTimes(1);

    reportCaughtError(new Error('x'));
    expect(fakeSentry.captureException).not.toHaveBeenCalled();

    await setCrashReportsEnabled(true);
    expect(fakeSentry.init).toHaveBeenCalledTimes(2);
    reportCaughtError(new Error('x'), 'in MapScreen');
    expect(fakeSentry.captureException).toHaveBeenCalledTimes(1);
  });
});

describe('sentryOptions', () => {
  it('sends crash reports only, scrubbed and tagged with the release', () => {
    const options = sentryOptions(DSN);
    expect(options).toMatchObject({
      sendDefaultPii: false,
      tracesSampleRate: 0,
      profilesSampleRate: 0,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
      enableAutoSessionTracking: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      enableNative: true,
      enableNativeCrashHandling: true,
      enableNetworkBreadcrumbs: false,
      enableCaptureFailedRequests: false,
      beforeSend: scrubEvent,
      beforeBreadcrumb: scrubBreadcrumb,
    });
    expect(options.release).toMatch(/^com\.overcastly\.huntclub@.+\+.+$/);
    expect(options.dist).toEqual(expect.any(String));
  });

  it('replaces the default breadcrumbs with ones that skip console and network', () => {
    const integrations = sentryOptions(DSN).integrations as (
      defaults: { name: string }[],
    ) => { name: string; options?: object }[];
    const result = integrations([{ name: 'Breadcrumbs' }, { name: 'Dedupe' }]);
    expect(result.map((i) => i.name)).toEqual(['Dedupe', 'Breadcrumbs']);
    expect(fakeSentry.breadcrumbsIntegration).toHaveBeenCalledWith(
      expect.objectContaining({ console: false, fetch: false, xhr: false }),
    );
  });

  it('turns off the native automatic breadcrumbs on iOS and Android', () => {
    expect(sentryOptions(DSN)).toMatchObject({
      enableNetworkEventBreadcrumbs: false,
      enableAutoBreadcrumbTracking: false,
      enableActivityLifecycleBreadcrumbs: false,
      enableAppLifecycleBreadcrumbs: false,
      enableSystemEventBreadcrumbs: false,
      enableAppComponentBreadcrumbs: false,
      enableUserInteractionBreadcrumbs: false,
    });
  });
});

describe('native crash user', () => {
  it('is one fixed id, the same on every phone, with nothing else', () => {
    expect(CRASH_REPORT_USER).toEqual({ id: 'anonymous' });
    expect(Object.isFrozen(CRASH_REPORT_USER)).toBe(true);
  });

  it('is handed to the native SDKs once they have started', () => {
    const { onReady } = sentryOptions(DSN);
    expect(fakeSentry.setUser).not.toHaveBeenCalled();
    onReady?.({ didCallNativeInit: true });
    expect(fakeSentry.setUser).toHaveBeenCalledTimes(1);
    expect(fakeSentry.setUser).toHaveBeenCalledWith(CRASH_REPORT_USER);
  });
});
