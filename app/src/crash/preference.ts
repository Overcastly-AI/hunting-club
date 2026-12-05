import { readDocumentSync, writeDocumentSync } from '../storage/documents';

/**
 * Send crash reports (Settings → About), on unless the hunter turned it off. Kept in a small file
 * rather than the database, so it is read before the first screen and crash reporting can start
 * before anything else can fail.
 */
export const CRASH_REPORTS_DEFAULT = true;
const FOLDER = 'settings';
const FILE = 'crash-reports.json';

export function loadCrashReportsEnabled(): boolean {
  const raw = readDocumentSync(FOLDER, FILE);
  if (raw === null) return CRASH_REPORTS_DEFAULT;
  try {
    const saved: unknown = JSON.parse(raw);
    return typeof saved === 'object' &&
      saved !== null &&
      'enabled' in saved &&
      typeof saved.enabled === 'boolean'
      ? saved.enabled
      : CRASH_REPORTS_DEFAULT;
  } catch {
    return CRASH_REPORTS_DEFAULT;
  }
}

export function saveCrashReportsEnabled(enabled: boolean): void {
  writeDocumentSync(FOLDER, FILE, JSON.stringify({ enabled }));
}
