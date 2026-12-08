/**
 * Domain enums that travel over the mesh.
 *
 * Each enum has a numeric wire code (used in app-port messages) and a stable
 * string key (used in SQLite columns and the club API, e.g. `check_ins.mode`).
 *
 * CheckInMode is defined here (check-ins never reach the cloud). Harvest sex is
 * stored in the club cloud data, so its keys come from @huntclub/shared (the
 * hand-written domain enums); this file only adds the frozen wire codes.
 */
import {
  HARVEST_SEXES,
  type HarvestSex as HarvestSexKey,
  type LocationPolicy,
} from '@huntclub/shared';

export { HARVEST_SEXES, type HarvestSexKey };

export enum CheckInMode {
  Stand = 1,
  /** In a zone (club; was "In an area": the same wire code). */
  Zone = 2,
  Spot = 3,
  Moving = 4,
}

/**
 * Database / JSON keys for CheckInMode (matches `check_ins.mode`). A zone keeps the key it had as
 * an area: it is stored on phones (check-ins, harvests) and in their columns' checks.
 */
export const CHECK_IN_MODE_KEYS = {
  [CheckInMode.Stand]: 'stand',
  [CheckInMode.Zone]: 'area',
  [CheckInMode.Spot]: 'spot',
  [CheckInMode.Moving]: 'moving',
} as const satisfies Record<CheckInMode, string>;
export type CheckInModeKey = (typeof CHECK_IN_MODE_KEYS)[CheckInMode];

/**
 * Wire codes for harvest sex, keyed by HARVEST_SEXES from @huntclub/shared.
 * These are protocol values: never renumber or reuse one. `satisfies` makes the
 * typecheck fail if a value is added to or removed from the shared enum without a
 * code here; a unit test pins the numbers.
 */
export const HARVEST_SEX_CODES = {
  unknown: 0,
  male: 1,
  female: 2,
} as const satisfies Record<HarvestSexKey, number>;
/** A harvest-sex wire code (0 = unknown, the omitted default). */
export type HarvestSex = (typeof HARVEST_SEX_CODES)[HarvestSexKey];

/**
 * Wire codes for what a hunter shares (a CheckIn's `share`) and for a club's location policy (a
 * StandListVersion's `policy`): the same keys, LOCATION_POLICIES from @huntclub/shared. Protocol
 * values: never renumber or reuse one; `satisfies` fails the typecheck if a key is added there
 * without a code here.
 */
export const LOCATION_SHARE_CODES = {
  exact: 1,
  zone: 2,
} as const satisfies Record<LocationPolicy, number>;
/** A location-share (or policy) wire code. */
export type LocationShareCode = (typeof LOCATION_SHARE_CODES)[LocationPolicy];

/** Inverts a code → key table, so the reverse mapping is derived, never retyped. */
function invert<K extends number, V extends string>(table: Record<K, V>): Record<V, K> {
  return Object.fromEntries(Object.entries(table).map(([k, v]) => [v, Number(k)])) as Record<V, K>;
}

/** Inverts a key → code table (the opposite direction of `invert`). */
function invertCodes<K extends string, V extends number>(table: Record<K, V>): Record<V, K> {
  return Object.fromEntries(Object.entries(table).map(([k, v]) => [v, k])) as Record<V, K>;
}

/**
 * What a hunter drops or draws in a direct message (a SharedShape app message): a pin, a line
 * (a track, a drag route) or an area (a closed ring). Wire codes: never renumber or reuse one.
 */
export enum SharedShapeKind {
  Pin = 1,
  Line = 2,
  Area = 3,
}

/** Database / JSON keys for SharedShapeKind (the phone's chat history). */
export const SHARED_SHAPE_KIND_KEYS = {
  [SharedShapeKind.Pin]: 'pin',
  [SharedShapeKind.Line]: 'line',
  [SharedShapeKind.Area]: 'area',
} as const satisfies Record<SharedShapeKind, string>;
export type SharedShapeKindKey = (typeof SHARED_SHAPE_KIND_KEYS)[SharedShapeKind];

/**
 * A hunter's answer to someone else's Ask for a Hand (a HelpReply app message). The latest answer
 * from a person wins. Wire codes: never renumber or reuse one.
 */
export enum HelpAnswer {
  Coming = 1,
  CantCome = 2,
}

export const CHECK_IN_MODE_BY_KEY = invert(CHECK_IN_MODE_KEYS);
export const SHARED_SHAPE_KIND_BY_KEY = invert(SHARED_SHAPE_KIND_KEYS);
/** Wire code → database key for harvest sex. */
export const HARVEST_SEX_KEYS = invertCodes(HARVEST_SEX_CODES);
/** Wire code → key for a location share or policy. */
export const LOCATION_SHARE_KEYS = invertCodes(LOCATION_SHARE_CODES);

/** Values of a numeric TypeScript enum (skips the reverse-mapping keys). */
export function enumValues<E extends Record<string, string | number>>(e: E): number[] {
  return Object.values(e).filter((v): v is number => typeof v === 'number');
}

/**
 * Texts are stored with a 200-character check (app migrations). The limit a hunter meets is in
 * bytes: TEXT_MAX_BYTES (textLimit.ts), which never exceeds this.
 */
export const MAX_TEXT_CHARS = 200;
