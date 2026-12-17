/**
 * The generic checks a kept safety snapshot is read back with (safetySnapshot.ts): each part of
 * it is JSON written by whichever build last ran, so every field is checked before it is used.
 */
import { isRecord } from '@huntclub/shared';

export type Check = (value: unknown) => boolean;
/** Each field's check. */
type Fields = Readonly<Record<string, Check>>;

export const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
export const isString = (value: unknown): value is string => typeof value === 'string';
export const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
export const isLatLon: Check = (value) =>
  isRecord(value) && isNumber(value.lat) && isNumber(value.lon);
export const isListOf =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(check);
export const oneOf =
  (values: readonly unknown[]): Check =>
  (value) =>
    values.includes(value);
export const enumValues = (e: object): readonly unknown[] => Object.values(e).filter(isNumber);

/**
 * `value` as a T when every `required` field passes its check, with each `optional` field that
 * fails its check dropped (read as absent); else undefined.
 */
export function readRecord<T>(
  value: unknown,
  required: Fields,
  optional: Fields = {},
): T | undefined {
  if (!isRecord(value)) return undefined;
  if (!Object.entries(required).every(([field, ok]) => ok(value[field]))) return undefined;
  const out = { ...value };
  for (const [field, ok] of Object.entries(optional)) {
    if (out[field] !== undefined && !ok(out[field])) delete out[field];
  }
  return out as T;
}

/** The entries of `value` that `read` accepts (none when it is not a list). */
export function listOf<T>(value: unknown, read: (entry: unknown) => T | undefined): T[] {
  return Array.isArray(value)
    ? value.map(read).filter((entry): entry is T => entry !== undefined)
    : [];
}
