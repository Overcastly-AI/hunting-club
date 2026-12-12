// The one logger for server code (club API, site forms, Stripe webhook, the other Lambdas).
// One JSON line per event: level, msg (the event name log searches use), time, then the fields.
// Fields pass a deny-list first, at every depth: secrets, channel keys, tokens, passwords,
// cookies, signatures, message and body text, email, raw IP addresses and Stripe objects never
// reach the logs. Errors are logged by name and code only: their message can carry user data.

export type LogLevel = 'info' | 'warn' | 'error';
export type LogFields = Readonly<Record<string, unknown>>;

/** What a denied value is replaced with, so a line still shows the field was there. */
export const REDACTED = '[redacted]';

/** Deeper than this, a value is cut (logs are lines, not dumps). */
const MAX_DEPTH = 6;

/** Keys owned by the line itself; a field cannot overwrite them. */
const RESERVED = new Set(['level', 'msg', 'time']);

/**
 * Denied key names, compared without case or separators ("Set-Cookie", "set_cookie" and
 * "setCookie" are one name). `exact` names match whole; `parts` match anywhere in the name.
 */
const DENY_EXACT = new Set([
  // Message and body text.
  'body',
  'rawbody',
  'message',
  'messages',
  'text',
  'content',
  // Raw IP addresses.
  'ip',
  'ips',
  'sourceip',
  'clientip',
  'remoteip',
  'ipaddress',
  'remoteaddress',
  'xforwardedfor',
  'xrealip',
  // Keys (channel, API, private, PSK).
  'key',
  'keys',
  'psk',
  'salt',
]);
const DENY_PARTS = [
  'secret',
  'psk',
  'channelkey',
  'apikey',
  'privatekey',
  'token',
  'authorization',
  'password',
  'passphrase',
  'credential',
  'cookie',
  'signature',
  'email',
];

const normalizeKey = (key: string) => key.toLowerCase().replace(/[^a-z0-9]/g, '');

/** True when a field with this name is never logged, whatever its value. */
export function isDeniedKey(key: string): boolean {
  const name = normalizeKey(key);
  return DENY_EXACT.has(name) || DENY_PARTS.some((part) => name.includes(part));
}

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

/** The value with every denied key, string and object replaced, at any depth. */
export function redact(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') return isDeniedString(value) ? REDACTED : value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Error) return errorFields(value);
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value)) return REDACTED;
  if (depth >= MAX_DEPTH || seen.has(value) || isStripeObject(value)) return REDACTED;
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1, seen));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = isDeniedKey(key) ? REDACTED : redact(item, depth + 1, seen);
  }
  return out;
}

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
  console.log(formatLogLine(level, msg, fields));
};

/** The server logger. `msg` is the event name; fields go through the deny-list. */
export const log = {
  info: write('info'),
  warn: write('warn'),
  error: write('error'),
} as const;
