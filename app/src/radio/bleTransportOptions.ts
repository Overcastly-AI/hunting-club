import { defaultTimers, type Timers } from '@huntclub/mesh';
import { Platform } from 'react-native';
import { BleState, type ConnectOptions } from 'react-native-ble-manager';

export type BleTransportOptions = {
  /** Android MAC address or iOS peripheral UUID. */
  peripheralId: string;
  /**
   * Keep retrying (with backoff) if the very first connect fails. True for a
   * remembered radio that may simply be off or out of range; false when
   * pairing a new radio, so a wrong PIN is not retried in a loop.
   */
  retryFirstConnect?: boolean;
  platform?: 'ios' | 'android';
  timers?: Timers;
  /** First reconnect delay; doubles each attempt up to `maxBackoffMs`. */
  initialBackoffMs?: number;
  maxBackoffMs?: number;
  /** GATT 133s in a row before refreshing the cache and suggesting re-pairing. */
  gatt133Threshold?: number;
  /**
   * Writes failed in a row, on a link that still says it is up, before the link is dropped and
   * connected again (a fresh handshake): a stuck GATT link must not hold up the send queue.
   */
  writeFailureThreshold?: number;
};

const DEFAULT_INITIAL_BACKOFF_MS = 1_000;
const DEFAULT_MAX_BACKOFF_MS = 30_000;
/** Reconnect delays double each attempt (core's capped exponential backoff). */
export const BACKOFF_FACTOR = 2;
const DEFAULT_GATT133_THRESHOLD = 3;
const DEFAULT_WRITE_FAILURE_THRESHOLD = 3;

/**
 * Bluetooth states in which no link can be made: switched off (Airplane mode, Control Centre,
 * quick settings) or being reset by iOS. iOS drops a connect pending then without ever answering
 * it, and ignores one asked for then, so a link attempt waits for Bluetooth to come back on.
 */
export const BLUETOOTH_OFF = 'Bluetooth is off';
/** disconnect() came while connect() was still setting up the link: connect() rejects with this. */
export const CONNECT_CANCELLED = 'Radio connect cancelled';
export const BLUETOOTH_DOWN: ReadonlySet<string> = new Set([
  BleState.Off,
  BleState.TurningOff,
  BleState.Resetting,
]);

/** The options with every default filled in (BleTransport's settings for its life). */
export type BleSettings = Required<Omit<BleTransportOptions, 'peripheralId'>>;

export function bleSettings(opts: BleTransportOptions): BleSettings {
  return {
    platform: opts.platform ?? (Platform.OS === 'ios' ? 'ios' : 'android'),
    timers: opts.timers ?? defaultTimers,
    initialBackoffMs: opts.initialBackoffMs ?? DEFAULT_INITIAL_BACKOFF_MS,
    maxBackoffMs: opts.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS,
    gatt133Threshold: opts.gatt133Threshold ?? DEFAULT_GATT133_THRESHOLD,
    writeFailureThreshold: opts.writeFailureThreshold ?? DEFAULT_WRITE_FAILURE_THRESHOLD,
    retryFirstConnect: opts.retryFirstConnect ?? false,
  };
}

/**
 * The options for a link attempt's connect. iOS: none; its connect has no timeout, so iOS
 * completes it when the radio comes back in range. Android, after a drop: autoconnect, so
 * Android's Bluetooth stack waits for the radio and links as soon as it is back in range, also
 * with the screen off, where a direct connect gives up after about 30 s. The reconnect backoff
 * stays the fallback for a connect that fails. The first connect stays direct, so pairing and
 * launch fail fast.
 */
export function connectOptions(
  platform: BleSettings['platform'],
  afterDrop: boolean,
): ConnectOptions | undefined {
  return platform === 'android' && afterDrop ? { autoconnect: true } : undefined;
}
