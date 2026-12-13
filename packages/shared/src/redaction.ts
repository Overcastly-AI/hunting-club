// The one deny-list for what never leaves a process, and the one walk that applies it. The server
// logger (packages/api log.ts) and the app's crash scrubber (app/src/crash/scrub.ts: Sentry and
// the on-phone error log) both read it, so a key added here is dropped from logs and crash
// reports alike. Plain functions: no Node, DOM or React Native code here.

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

/** True when a field with this name is never logged or reported, whatever its value. */
export function isDeniedKey(key: string): boolean {
  const name = normalizeKey(key);
  return DENY_EXACT.has(name) || DENY_PARTS.some((part) => name.includes(part));
}

/**
 * What a crash report also drops, on top of `isDeniedKey`: any key that ends in one of these
 * (a channel's `joinKey`, a `messageBody`, a stand's `lat`, a `joinLink`). Places, links, codes
 * and sessions never leave a hunter's phone, though the server logs some of them (an error's
 * `code`, a route).
 */
const CRASH_DENY_SUFFIX =
  /(key|passwd|auth|session|body|text|message|messages|payload|content|qr|invite|join|link|url|uri|href|code|phone|lat|lon|lng|latitude|longitude|coord|coords|coordinates|position|location|geo|place|address)$/i;

/** True when a field with this name never reaches a crash report or the on-phone error log. */
export function isDeniedCrashKey(key: string): boolean {
  return isDeniedKey(key) || CRASH_DENY_SUFFIX.test(key);
}

/** A `RedactRules.leaf` result: walk into the value as usual (or keep it, if not an object). */
export const WALK_INTO: unique symbol = Symbol('walk into');

/** How one surface redacts: which keys go, what replaces them and how its leaves change. */
export interface RedactRules {
  isDeniedKey(key: string): boolean;
  /** What a denied key's value, a value past `maxDepth` and an object seen before become. */
  replacement: string;
  /** Deeper than this, a value is cut. */
  maxDepth: number;
  /** Every value first: its replacement, or `WALK_INTO`. */
  leaf(value: unknown): unknown;
}

/**
 * The value with every denied key replaced, at any depth, and each value first passed to
 * `rules.leaf`. Objects and arrays are copied, never changed; a cycle (or any object met twice)
 * is replaced rather than walked again.
 */
export function redactTree(
  value: unknown,
  rules: RedactRules,
  depth = 0,
  seen = new WeakSet<object>(),
): unknown {
  const leaf = rules.leaf(value);
  if (leaf !== WALK_INTO) return leaf;
  if (value === null || typeof value !== 'object') return value;
  if (depth >= rules.maxDepth || seen.has(value)) return rules.replacement;
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => redactTree(item, rules, depth + 1, seen));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = rules.isDeniedKey(key)
      ? rules.replacement
      : redactTree(item, rules, depth + 1, seen);
  }
  return out;
}
