import { Share } from 'react-native';

import { crashCopy } from './copy';
import { formatErrorLog, readErrorLog, type ErrorLogEntry } from './errorLog';
import { appBuild } from './sentry';

/**
 * Opens the phone's share sheet with the error log as plain text (already scrubbed: ./scrub).
 * Needs no provider (the log is a file, not the database), so the crash screens can offer it
 * when the providers themselves failed; Settings → About shares from here too. Offline.
 */
export function shareErrorLog(entries: readonly ErrorLogEntry[] = readErrorLog()): void {
  Share.share({
    title: crashCopy.errorLog.shareTitle,
    message: formatErrorLog(entries, appBuild()),
  }).catch(() => {
    // Nothing to do if the sheet can't open; the log stays on the phone.
  });
}
