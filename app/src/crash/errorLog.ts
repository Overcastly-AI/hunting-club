import { APP_NAME } from '@huntclub/shared/app';

import { readDocumentSync, writeDocumentSync } from '../storage/documents';
import { errorCode } from './errorCode';
import { scrubString } from './scrub';

/**
 * The on-phone error log: JavaScript errors (fatal ones, and screens that stopped), kept so a
 * tester can share them from Settings → About. Offline, no account, nothing sent anywhere. Each
 * entry is scrubbed like a crash report (./scrub) and written before the error is passed on, so
 * it is on disk even when the app is about to close.
 */
export type ErrorLogEntry = {
  /** When it happened (ms since epoch). */
  at: number;
  /** True when it closed the app; false when a screen stopped and could reopen. */
  fatal: boolean;
  name: string;
  message: string;
  /** The JavaScript stack. */
  stack?: string;
  /** Which components were drawing, when React gave it: often the most telling part. */
  componentStack?: string;
};

/** Newest entries kept (older ones drop off). */
export const MAX_ERROR_LOG_ENTRIES = 20;
const STACK_LINES = 25;
/**
 * Each part has its own length cap, so a long JavaScript stack (long file paths, deep calls) can
 * never crowd out the component stack.
 */
export const ERROR_LOG_CAPS = { message: 500, stack: 1500, componentStack: 1500 } as const;
const FOLDER = 'diagnostics';
const FILE = 'error-log.json';

function isEntry(value: unknown): value is ErrorLogEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.at === 'number' &&
    typeof entry.fatal === 'boolean' &&
    typeof entry.name === 'string' &&
    typeof entry.message === 'string'
  );
}

/** The log, oldest first; empty if there is none or it can't be read. */
export function readErrorLog(): ErrorLogEntry[] {
  const raw = readDocumentSync(FOLDER, FILE);
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
  } catch {
    return [];
  }
}

function firstLines(text: string | undefined, lines: number): string | undefined {
  return text?.split('\n').slice(0, lines).join('\n').trim() || undefined;
}

/** One log entry for a thrown value (an Error, a string, anything), scrubbed. */
export function errorLogEntry(
  error: unknown,
  { fatal, componentStack, at }: { fatal: boolean; componentStack?: string | null; at: number },
): ErrorLogEntry {
  const isError = error instanceof Error;
  const stack = firstLines(isError ? error.stack : undefined, STACK_LINES);
  const components = firstLines(componentStack ?? undefined, STACK_LINES);
  return {
    at,
    fatal,
    name: isError ? error.name : typeof error,
    message: scrubString(isError ? error.message : String(error), ERROR_LOG_CAPS.message),
    ...(stack ? { stack: scrubString(stack, ERROR_LOG_CAPS.stack) } : {}),
    ...(components
      ? { componentStack: scrubString(components, ERROR_LOG_CAPS.componentStack) }
      : {}),
  };
}

/** The short code for a thrown value (./errorCode), from its scrubbed entry, as the log shows it. */
export function errorCodeOf(error: unknown): string {
  return errorCode(errorLogEntry(error, { fatal: false, at: 0 }));
}

/**
 * Adds an error to the log, at once (a fatal error closes the app right after). Never throws:
 * a failure here must not hide the error being recorded.
 */
export function recordError(
  error: unknown,
  options: { fatal: boolean; componentStack?: string | null; at?: number },
): void {
  try {
    const entry = errorLogEntry(error, { ...options, at: options.at ?? Date.now() });
    const entries = [...readErrorLog(), entry].slice(-MAX_ERROR_LOG_ENTRIES);
    writeDocumentSync(FOLDER, FILE, JSON.stringify(entries));
  } catch {
    // The log is a convenience; the error itself still goes on to its handler.
  }
}

export function clearErrorLog(): void {
  writeDocumentSync(FOLDER, FILE, '[]');
}

/** The log as plain text to share: the app's version and build, then each entry, newest first. */
export function formatErrorLog(
  entries: readonly ErrorLogEntry[],
  app: { version: string; build: string },
): string {
  const head = `${APP_NAME} ${app.version} (${app.build})`;
  const body = [...entries]
    .reverse()
    .map((entry) =>
      [
        `${new Date(entry.at).toISOString()} ${entry.fatal ? 'FATAL' : 'screen stopped'} ${errorCode(entry)}`,
        `${entry.name}: ${entry.message}`,
        ...(entry.stack ? [entry.stack] : []),
        ...(entry.componentStack ? [entry.componentStack] : []),
      ].join('\n'),
    );
  return [head, ...body].join('\n\n');
}
