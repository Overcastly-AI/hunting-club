import type { Breadcrumb, ErrorEvent } from '@sentry/react-native';

/**
 * The one scrubber for anything that leaves the app as a crash report (Sentry's beforeSend and
 * beforeBreadcrumb) or is kept in the on-phone error log the tester shares. It drops what must
 * never leave a hunter's phone: message bodies, channel keys and PSKs, QR codes, join and invite
 * links and tokens, sign-in tokens, and anything that looks like a place (lat/lon).
 */

export const FILTERED = '[Filtered]';
const COORDINATE = '[coord]';

/** Longest string kept from an error (a message or a stack). */
export const MAX_SCRUBBED_LENGTH = 2000;

/**
 * Keys whose values are never kept, wherever they appear in an event's free-form data (breadcrumb
 * data, extra, tags, contexts): keys and tokens, bodies and text, codes and links, places.
 */
const SENSITIVE_KEY =
  /(key|psk|token|secret|password|passwd|authorization|auth|cookie|session|body|text|payload|content|qr|invite|join|link|url|uri|href|code|email|phone|lat|lon|lng|latitude|longitude|coord|coords|coordinates|position|location|geo|place|address)$/i;

/** Breadcrumb categories never sent: console output and network requests (their URLs carry ids). */
const DROPPED_BREADCRUMB_CATEGORIES = new Set(['console', 'fetch', 'xhr', 'http']);

/** Any URL (https, our huntclub:// scheme, meshtastic://): only its scheme and host are kept. */
const URL_PATTERN = /\b([a-z][a-z0-9+.-]*:\/\/)([^\s/?#"'<>]*)([^\s"'<>]*)/gi;
const JWT_PATTERN = /\beyJ[\w-]+\.[\w-]+\.[\w-]*/g;
const BEARER_PATTERN = /\b(bearer|basic)\s+\S+/gi;
/** A run long enough to be a key, PSK, token or id (base64, base64url, hex or a UUID). */
const TOKEN_PATTERN = /[A-Za-z0-9+/_=-]{16,}/g;
/** A decimal with four or more places: as precise as a position (about 11 m). */
const COORDINATE_PATTERN = /-?\d{1,3}\.\d{4,}/g;

/** True for a run that mixes letters and digits, as keys and tokens do (plain words don't). */
function looksLikeToken(run: string): boolean {
  return /\d/.test(run) && /[A-Za-z]/.test(run);
}

/**
 * One string, with links, tokens, keys and coordinates taken out, cut to `maxLength` (by default
 * MAX_SCRUBBED_LENGTH).
 */
export function scrubString(value: string, maxLength = MAX_SCRUBBED_LENGTH): string {
  const scrubbed = value
    .replace(URL_PATTERN, (_match, scheme: string, host: string, rest: string) =>
      rest ? `${scheme}${host}/${FILTERED}` : `${scheme}${host}`,
    )
    .replace(JWT_PATTERN, FILTERED)
    .replace(BEARER_PATTERN, (_match, scheme: string) => `${scheme} ${FILTERED}`)
    .replace(TOKEN_PATTERN, (run) => (looksLikeToken(run) ? FILTERED : run))
    .replace(COORDINATE_PATTERN, COORDINATE);
  return scrubbed.length > maxLength ? `${scrubbed.slice(0, maxLength)}…` : scrubbed;
}

/** True for a number precise enough to be a latitude or longitude. */
function looksLikeCoordinate(value: number): boolean {
  return !Number.isInteger(value) && Math.abs(value) <= 180 && /\.\d{4,}$/.test(`${value}`);
}

const MAX_DEPTH = 8;

/**
 * Free-form data (breadcrumb data, extra, tags, contexts), walked: sensitive keys filtered,
 * strings scrubbed, position-like numbers dropped.
 */
export function scrubData(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrubString(value);
  if (typeof value === 'number') return looksLikeCoordinate(value) ? COORDINATE : value;
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return FILTERED;
  if (Array.isArray(value)) return value.map((item) => scrubData(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SENSITIVE_KEY.test(key) ? FILTERED : scrubData(item, depth + 1);
  }
  return out;
}

function scrubRecord<T>(value: T | undefined): T | undefined {
  return value === undefined ? undefined : (scrubData(value) as T);
}

/** Sentry's beforeBreadcrumb: console and network breadcrumbs dropped, the rest scrubbed. */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.type === 'http') return null;
  if (breadcrumb.category && DROPPED_BREADCRUMB_CATEGORIES.has(breadcrumb.category)) return null;
  return {
    ...breadcrumb,
    message: breadcrumb.message === undefined ? undefined : scrubString(breadcrumb.message),
    data: scrubRecord(breadcrumb.data),
  };
}

/**
 * Sentry's beforeSend: no user, IP, request or device name; error messages, breadcrumbs and
 * free-form data scrubbed; stack frames kept, without their local variables.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const { user: _user, request: _request, server_name: _server, ...rest } = event;
  const device = rest.contexts?.device;
  const contexts = rest.contexts && {
    ...rest.contexts,
    ...(device ? { device: { ...device, name: undefined } } : {}),
  };
  return {
    ...rest,
    message: rest.message === undefined ? undefined : scrubString(rest.message),
    exception: rest.exception && {
      ...rest.exception,
      values: rest.exception.values?.map((value) => ({
        ...value,
        value: value.value === undefined ? undefined : scrubString(value.value),
        stacktrace: value.stacktrace && {
          ...value.stacktrace,
          frames: value.stacktrace.frames?.map(({ vars: _vars, ...frame }) => frame),
        },
      })),
    },
    breadcrumbs: rest.breadcrumbs
      ?.map(scrubBreadcrumb)
      .filter((crumb): crumb is Breadcrumb => crumb !== null),
    extra: scrubRecord(rest.extra),
    tags: scrubRecord(rest.tags),
    contexts: scrubRecord(contexts),
  };
}
