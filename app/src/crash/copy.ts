import { APP_NAME } from '@huntclub/shared/app';

/**
 * Every word about crash reports and the error log, in one place: Settings → About and the
 * screen shown when part of the app stops.
 */
export const crashCopy = {
  reports: {
    title: 'Send crash reports',
    detail:
      'If the app crashes, send what went wrong to Sentry, our crash reporting service. Never your messages, QR codes or location.',
  },
  errorLog: {
    title: 'Error log',
    empty: 'No errors on this phone.',
    count: (n: number) => (n === 1 ? '1 error on this phone' : `${n} errors on this phone`),
    share: 'Share error log',
    clear: 'Clear error log',
    shareTitle: `${APP_NAME} error log`,
  },
  fallback: {
    screens: {
      title: 'This screen stopped',
      body: 'Your radio link and check-in are still running. Reopen to carry on.',
    },
    app: {
      title: 'The app stopped',
      body: 'Reopen to reconnect your radio. If you were checked in, check in again.',
    },
    retry: 'Reopen',
    /** Under the message: a short code to read out to us (./errorCode). */
    code: (code: string) => `Error code ${code}`,
  },
} as const;
