import { fnv1a32 } from '@huntclub/shared';

import type { ErrorLogEntry } from './errorLog';

/**
 * A short code for an error that a hunter can read out over the phone: the error's name and a
 * hash of the first stack frame in the app's own code, e.g. `TypeError-3FA9C1`. The same error
 * at the same place gives the same code, on iOS and Android and in the shared error log. Built
 * from a scrubbed log entry (./errorLog), and never from the message, so it carries no channel
 * key, message body, name or place.
 */
export function errorCode(entry: Pick<ErrorLogEntry, 'name' | 'stack'>): string {
  const name = entry.name.replace(/[^\w$]/g, '').slice(0, MAX_NAME) || 'Error';
  const frame = firstAppFrame(entry.stack);
  return frame === undefined ? name : `${name}-${hashCode(frame)}`;
}

const MAX_NAME = 40;
const HASH_DIGITS = 6;

/** A stack line that is a frame: Hermes and V8 (`at fn (file:1:2)`) or JavaScriptCore (`fn@file:1:2`). */
const FRAME = /^at\s|^[^\s@]*@\S/;
/** Frames outside the app's own code: the engine's native functions and dependencies. */
const NOT_APP = /\(native\)|\[native code\]|node_modules|node:internal/;

/** The first frame in the app's own code, trimmed, or undefined when the stack has none. */
export function firstAppFrame(stack: string | undefined): string | undefined {
  return stack
    ?.split('\n')
    .map((line) => line.trim())
    .find((line) => FRAME.test(line) && !NOT_APP.test(line));
}

function hashCode(text: string): string {
  return fnv1a32(text).toString(16).toUpperCase().padStart(8, '0').slice(0, HASH_DIGITS);
}
