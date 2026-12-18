// The one logger for server code (club API, site forms, Stripe webhook, the other Lambdas).
// One JSON line per event: level, msg (the event name log searches use), time, then the fields.
// Fields pass the shared deny-list (@huntclub/shared redaction.ts) first, at every depth: secrets, channel keys, tokens, passwords,
// cookies, signatures, message and body text, email, raw IP addresses and Stripe objects never
// reach the logs. Errors are logged by name and code only: their message can carry user data.

import { isDeniedKey, redactTree, WALK_INTO, type RedactRules } from '@huntclub/shared';

export type LogLevel = 'info' | 'warn' | 'error';
export type LogFields = Readonly<Record<string, unknown>>;

/** What a denied value is replaced with, so a line still shows the field was there. */
export const REDACTED = '[redacted]';

/** Deeper than this, a value is cut (logs are lines, not dumps). */
const MAX_DEPTH = 6;

/** Keys owned by the line itself; a field cannot overwrite them. */
const RESERVED = new Set(['level', 'msg', 'time']);

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;
/** An IPv6 address: a `::` run, or eight colon-separated hex groups. */
const IPV6 = /(?:^|[^\w:])(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}(?=$|[^\w:])/i;
const isIpv6 = (value: string) =>
  IPV6.test(value) && (value.includes('::') || (value.match(/:/g)?.length ?? 0) === 7);

/** True for a string that carries an email address or a raw IP address. */
function isDeniedString(value: string): boolean {
  return EMAIL.test(value) || IPV4.test(value) || isIpv6(value);
}

/** Every Stripe API object names its type in `object` ("subscription", "customer", ...). */
const isStripeObject = (value: object) =>
  typeof (value as { object?: unknown }).object === 'string' &&
  typeof (value as { id?: unknown }).id === 'string';

/** An error as it may be logged: its name and code, never its message. */
export function errorFields(error: unknown): { error: string; code?: string } {
  if (!(error instanceof Error)) return { error: 'unknown' };
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' || typeof code === 'number'
    ? { error: error.name, code: String(code) }
    : { error: error.name };
}

/** A value the deny-list replaces or rewrites before the walk reaches into it. */
function logLeaf(value: unknown): unknown {
  if (typeof value === 'string') return isDeniedString(value) ? REDACTED : value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (value instanceof Error) return errorFields(value);
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value)) return REDACTED;
  if (value !== null && typeof value === 'object' && isStripeObject(value)) return REDACTED;
  return WALK_INTO;
}

const LOG_RULES: RedactRules = {
  isDeniedKey,
  replacement: REDACTED,
  maxDepth: MAX_DEPTH,
  leaf: logLeaf,
};

/** The value with every denied key, string and object replaced, at any depth. */
export const redact = (value: unknown): unknown => redactTree(value, LOG_RULES);

/** The JSON line for one event (exported for tests; call `log` instead). */
export function formatLogLine(
  level: LogLevel,
  msg: string,
  fields: LogFields = {},
  now = new Date(),
) {
  const line: Record<string, unknown> = { level, msg, time: now.toISOString() };
  const safe = redact(fields) as Record<string, unknown>;
  for (const [key, value] of Object.entries(safe)) if (!RESERVED.has(key)) line[key] = value;
  return JSON.stringify(line);
}

const write = (level: LogLevel) => (msg: string, fields?: LogFields) => {
  // One stream for every level: the level is in the line, and Lambda sends stdout to CloudWatch.
  // eslint-disable-next-line no-console -- the server logger's one write: every log line goes here
  console.log(formatLogLine(level, msg, fields));
};

/** The server logger. `msg` is the event name; fields go through the deny-list. */
export const log = {
  info: write('info'),
  warn: write('warn'),
  error: write('error'),
} as const;
