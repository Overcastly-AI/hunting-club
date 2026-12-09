/**
 * Whether two plain data values (JSON-like: primitives, arrays, plain objects) hold the same
 * thing, compared all the way down. A key whose value is undefined counts as absent, as it does
 * once the value is serialized. Used to skip work when a recomputed snapshot is unchanged (the
 * map's data, rebuilt on every packet).
 */
export function structurallyEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => structurallyEqual(item, b[i]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) if (!structurallyEqual(left[key], right[key])) return false;
  return true;
}
