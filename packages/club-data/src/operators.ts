/**
 * The operator allow-list: the Cognito subs of the product owner's accounts, kept in SSM Parameter
 * Store (`/hunt-club-mesh/<env>/operator-subs`, a StringList or a comma list; not a secret, but
 * never in the repo). authz.ts decides with it (isOperator); this module only loads and caches it.
 *
 * Missing or empty means nobody is an operator: operator features are off and nothing errors.
 */

/** The current allow-list (each call may answer from the cache). */
export type OperatorSubs = () => Promise<ReadonlySet<string>>;

/** Nobody is an operator: the default where no list is wired (tests, Lambdas without one). */
export const NO_OPERATORS: OperatorSubs = () => Promise.resolve(new Set());

/** How long a loaded list is used before it is read again (per Lambda container). */
export const OPERATOR_LIST_CACHE_MS = 5 * 60_000;

/** The subs in a StringList or comma list (blanks and spaces dropped). Missing: none. */
export function parseOperatorSubs(value: string | undefined): ReadonlySet<string> {
  return new Set(
    (value ?? '')
      .split(',')
      .map((sub) => sub.trim())
      .filter((sub) => sub !== ''),
  );
}

export interface OperatorListOptions {
  /** Clock in ms; injectable for tests. */
  now?: () => number;
  cacheMs?: number;
  /**
   * A read failed (not a missing parameter: the loader answers undefined for that). The list is
   * then empty, fail closed, and read again on the next call. Never given the list itself.
   */
  onError?: (error: unknown) => void;
}

/**
 * The allow-list read with `load` (the parameter's value, or undefined when it does not exist),
 * cached for `cacheMs`. Concurrent calls share one read.
 */
export function cachedOperatorSubs(
  load: () => Promise<string | undefined>,
  options: OperatorListOptions = {},
): OperatorSubs {
  const now = options.now ?? Date.now;
  const cacheMs = options.cacheMs ?? OPERATOR_LIST_CACHE_MS;
  let cached: { at: number; subs: Promise<ReadonlySet<string>> } | undefined;
  return () => {
    const at = now();
    if (cached && at - cached.at < cacheMs) return cached.subs;
    const entry = {
      at,
      subs: load().then(parseOperatorSubs, (error: unknown) => {
        if (cached === entry) cached = undefined;
        options.onError?.(error);
        return new Set<string>();
      }),
    };
    cached = entry;
    return entry.subs;
  };
}
