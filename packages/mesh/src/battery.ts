/**
 * Reading a radio's battery_level the way stock Meshtastic firmware means it.
 * The app's words for each reading live in the app's copy; this file only
 * decides which reading it is.
 */
import { MINUTE_MS } from '@huntclub/shared';

/**
 * battery_level firmware reports when the radio runs from external power:
 * no battery, or a battery that is charging (MAGIC_USB_BATTERY_LEVEL).
 */
export const POWERED_BATTERY_LEVEL = 101;

/**
 * Stock firmware refreshes our own radio's metrics on the phone about once a
 * minute. Older than this, the reading is shown with its age.
 */
export const BATTERY_STALE_AFTER_MS = 10 * MINUTE_MS;

export type BatteryReading =
  | { kind: 'percent'; percent: number }
  /** On external power: charging, or no battery. */
  | { kind: 'powered' }
  /** Not reported, or 0 (firmware sends 0 when it can't read the battery). */
  | { kind: 'unknown' };

export type BatteryView = BatteryReading & {
  /** ms since the reading arrived, when it is older than BATTERY_STALE_AFTER_MS. */
  staleMs?: number;
};

/** What a DeviceMetrics.battery_level means. */
export function readBattery(level: number | undefined): BatteryReading {
  if (level === undefined || !Number.isFinite(level) || level <= 0) return { kind: 'unknown' };
  if (level >= POWERED_BATTERY_LEVEL) return { kind: 'powered' };
  return { kind: 'percent', percent: Math.round(level) };
}

/** A battery reading plus its age once it is stale. `at` is when it arrived (phone clock, ms). */
export function describeBattery(
  level: number | undefined,
  at: number | undefined,
  now: number,
): BatteryView {
  const reading = readBattery(level);
  if (reading.kind === 'unknown' || at === undefined) return reading;
  const age = now - at;
  return age >= BATTERY_STALE_AFTER_MS ? { ...reading, staleMs: age } : reading;
}
