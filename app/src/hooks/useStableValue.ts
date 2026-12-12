import { useMemo } from 'react';

/**
 * `value`, kept as the same object while its JSON is the same: a plain-data value built anew on
 * every render (the rects a sheet covers) can be a memo's or an effect's dependency without
 * recomputing it each render. Only for JSON data (no functions, dates or class instances).
 */
export function useStableValue<T>(value: T): T {
  const key = JSON.stringify(value);
  return useMemo(() => JSON.parse(key) as T, [key]);
}
