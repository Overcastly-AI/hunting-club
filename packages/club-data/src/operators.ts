/**
 * Lists the club API reads from SSM Parameter Store (a StringList or a comma list; not secrets,
 * but never in the repo), loaded and cached per Lambda container:
 * - the operator allow-list: the Cognito subs of the product owner's accounts
 *   (`/hunt-club-mesh/<env>/operator-subs`). authz.ts decides with it (isOperator).
 * - the internal accounts: subs, club ids and emails left out of product metrics
 *   (`/hunt-club-mesh/<env>/internal-accounts`, productEvents.ts).
 *
 * Missing or empty means nobody is on the list: those features are off and nothing errors.
 */

/** A list's current entries (each call may answer from the cache). */
export type CachedList = () => Promise<ReadonlySet<string>>;
/** The operator allow-list. */
export type OperatorSubs = CachedList;

/** Nobody is an operator: the default where no list is wired (tests, Lambdas without one). */
export const NO_OPERATORS: OperatorSubs = () => Promise.resolve(new Set());

/** How long a loaded value is used before it is read again (per Lambda container). */
export const OPERATOR_LIST_CACHE_MS = 5 * 60_000;

/** The entries of a StringList or comma list (blanks and spaces dropped). Missing: none. */
export function parseListParameter(value: string | undefined): ReadonlySet<string> {
  return new Set(
    (value ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry !== ''),
  );
}

export interface CacheOptions {
  /** Clock in ms; injectable for tests. */
  now?: () => number;
  cacheMs?: number;
}

/**
 * `load`'s value, cached for `cacheMs`. Concurrent calls share one read. A failed read is not
 * kept: it rejects, and the next call reads again.
 */
export function cachedValue<T>(
  load: () => Promise<T>,
  options: CacheOptions = {},
): () => Promise<T> {
  const now = options.now ?? Date.now;
  const cacheMs = options.cacheMs ?? OPERATOR_LIST_CACHE_MS;
  let cached: { at: number; value: Promise<T> } | undefined;
  return () => {
    const at = now();
    if (cached && at - cached.at < cacheMs) return cached.value;
    const entry = { at, value: load() };
    cached = entry;
    entry.value.catch(() => {
      if (cached === entry) cached = undefined;
    });
    return entry.value;
  };
}

export interface ListParameterOptions extends CacheOptions {
  /**
   * A read failed (not a missing parameter: the loader answers undefined for that). The list is
   * then empty, fail closed, and read again on the next call. Never given the list itself.
   */
  onError?: (error: unknown) => void;
}

/** The list read with `load` (the parameter's value, or undefined when it does not exist), cached. */
export function cachedListParameter(
  load: () => Promise<string | undefined>,
  options: ListParameterOptions = {},
): CachedList {
  const cached = cachedValue(async () => parseListParameter(await load()), options);
  return () =>
    cached().catch((error: unknown) => {
      options.onError?.(error);
      return new Set<string>();
    });
}
