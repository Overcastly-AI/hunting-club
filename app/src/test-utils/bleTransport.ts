/**
 * A BleTransport over the fake react-native-ble-manager (fakeBleManager), with everything it tells
 * the app recorded: the bytes from the radio, link statuses, reconnect delays and re-pair hints.
 * Needs react-native-ble-manager mocked with fakeBleManagerModule.
 */
import type { LinkStatus } from '@huntclub/mesh';

import { resetBleStartedForTests } from '../radio/bleManager';
import { BleTransport } from '../radio/BleTransport';
import type { BleTransportOptions } from '../radio/bleTransportOptions';
import { resetFakeBle } from './fakeBleManager';

/** The radio's Bluetooth id in the transport tests. */
export const BLE_RADIO_ID = 'AA:BB:CC:DD:EE:FF';

/** A transport to BLE_RADIO_ID (Android unless `opts` says otherwise) and what it reported. */
export function bleTransport(opts: Partial<BleTransportOptions> = {}) {
  const transport = new BleTransport({ peripheralId: BLE_RADIO_ID, platform: 'android', ...opts });
  const received: number[][] = [];
  const statuses: LinkStatus[] = [];
  const reconnects: number[] = [];
  const repairs: string[] = [];
  transport.onFromRadio((b) => received.push(Array.from(b)));
  transport.onStatus((s) => statuses.push(s));
  transport.onReconnecting((e) => reconnects.push(e.delayMs));
  transport.onRepairNeeded((e) => repairs.push(e.reason));
  return { transport, received, statuses, reconnects, repairs };
}

/** Lets pending promise chains (the drain loop) run, under fake timers. */
export const flushBle = () => jest.advanceTimersByTimeAsync(0);

/** The hooks every BleTransport test file runs: fake timers and a fresh fake Bluetooth stack. */
export function bleTransportHooks() {
  beforeEach(() => {
    jest.useFakeTimers();
    resetFakeBle();
    resetBleStartedForTests();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
}
