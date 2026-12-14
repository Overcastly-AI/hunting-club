/**
 * In-memory stand-in for react-native-ble-manager, scripted by tests.
 *
 *   jest.mock('react-native-ble-manager', () =>
 *     jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
 *   );
 *
 * It models one Meshtastic radio: fromRadio is a queue of packets that reads
 * drain (an empty read means the queue is empty), writes are recorded, and
 * tests can fail the next connects, notify fromNum or drop the link.
 */
/* eslint-disable @typescript-eslint/only-throw-error, @typescript-eslint/prefer-promise-reject-errors -- react-native-ble-manager fails with strings; the fake fails the same way */
import { MESHTASTIC_BLE } from '@huntclub/mesh';
import type {
  BleDisconnectPeripheralEvent,
  BleManagerDidUpdateStateEvent,
  BleManagerDidUpdateValueForCharacteristicEvent,
  ConnectOptions,
  Peripheral,
  ScanOptions,
} from 'react-native-ble-manager';

// The real enums, without loading the native module.
const types = jest.requireActual<typeof import('react-native-ble-manager')>(
  'react-native-ble-manager/dist/cjs/types',
);

type Listener<T> = (event: T) => void;

/** Calls a test can fail once (failNext) beyond connect, read and write, which have their own. */
export type FailableCall =
  | 'checkState'
  | 'disconnect'
  | 'stopNotification'
  | 'refreshCache'
  | 'requestMTU'
  | 'retrieveServices'
  | 'startNotification'
  | 'scan';
/** Calls a test can hold pending until it releases them (hold). */
export type HoldableCall = 'checkState' | 'connect' | 'startNotification';

class ListenerSet<T> {
  private readonly listeners = new Set<Listener<T>>();
  add(cb: Listener<T>) {
    this.listeners.add(cb);
    return { remove: () => this.listeners.delete(cb) };
  }
  emit(event: T) {
    for (const cb of [...this.listeners]) cb(event);
  }
  get size() {
    return this.listeners.size;
  }
}

export type WriteRecord = {
  peripheralId: string;
  characteristic: string;
  data: number[];
  maxByteSize?: number;
};

export class FakeBleManager {
  /** Packets the radio has queued for the phone. */
  fromRadio: number[][] = [];
  writes: WriteRecord[] = [];
  /** Errors to throw from the next connect() calls, in order. */
  connectErrors: string[] = [];
  /** Error to throw from the next read(), once. */
  readError: string | undefined;
  /** Errors to throw from the next write() calls, in order, with the link still up. */
  writeErrors: string[] = [];
  /** Leave connect() pending (radio out of range on iOS). */
  holdConnect = false;
  /** Errors to throw from the next call of each of these, once. */
  failNext: Partial<Record<FailableCall, string>> = {};
  /** Calls held pending until the test releases them (hold). */
  private held = new Map<HoldableCall, Promise<void>>();
  mtuGranted = 512;
  state: string = types.BleState.On;
  scanResults: Peripheral[] = [];
  connected = new Set<string>();
  calls: string[] = [];
  /** The options of every connect() call, in order. */
  connectOptions: (ConnectOptions | undefined)[] = [];
  readCount = 0;

  readonly discover = new ListenerSet<Peripheral>();
  readonly stopScanEvent = new ListenerSet<{ status?: number }>();
  readonly valueUpdate = new ListenerSet<BleManagerDidUpdateValueForCharacteristicEvent>();
  readonly disconnectEvent = new ListenerSet<BleDisconnectPeripheralEvent>();
  readonly stateUpdate = new ListenerSet<BleManagerDidUpdateStateEvent>();

  private log(call: string) {
    this.calls.push(call);
  }

  // ---- Test controls ----

  /** The radio signals new data on fromNum (upper case, as iOS reports UUIDs). */
  notifyFromNum(peripheralId: string, characteristic = MESHTASTIC_BLE.fromNumUuid.toUpperCase()) {
    this.valueUpdate.emit({
      peripheral: peripheralId,
      characteristic,
      service: '',
      value: [1, 0, 0, 0],
    });
  }

  /** The link drops (radio walked out of range, GATT error, …). */
  dropLink(peripheralId: string, extra: Partial<BleDisconnectPeripheralEvent> = {}) {
    this.connected.delete(peripheralId);
    this.disconnectEvent.emit({ peripheral: peripheralId, ...extra });
  }

  setBluetoothState(state: string) {
    this.state = state;
    this.stateUpdate.emit({ state } as BleManagerDidUpdateStateEvent);
  }

  /**
   * Holds the next calls of `call` pending (a slow radio, iOS waiting on it) until the returned
   * release runs; they then answer as usual.
   */
  hold(call: HoldableCall): () => void {
    let release: () => void = () => undefined;
    this.held.set(
      call,
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    return () => {
      this.held.delete(call);
      release();
    };
  }

  /** Throws the error set for `call` in failNext, once. */
  private failIfAsked(call: FailableCall) {
    const error = this.failNext[call];
    if (error === undefined) return;
    delete this.failNext[call];
    throw error;
  }

  // ---- react-native-ble-manager API ----

  async start(_options?: object) {
    this.log('start');
  }
  async checkState() {
    // Only a held call waits: an unheld one answers in the same turn as before.
    const held = this.held.get('checkState');
    if (held) await held;
    this.failIfAsked('checkState');
    return this.state;
  }
  connect(peripheralId: string, options?: ConnectOptions) {
    this.log(`connect ${peripheralId}`);
    this.connectOptions.push(options);
    const error = this.connectErrors.shift();
    const held = this.held.get('connect');
    if (held) return held.then(() => this.answerConnect(peripheralId, error));
    return this.answerConnect(peripheralId, error);
  }
  private answerConnect(peripheralId: string, error: string | undefined) {
    if (error) return Promise.reject(error);
    if (this.holdConnect) return new Promise<void>(() => undefined);
    this.connected.add(peripheralId);
    return Promise.resolve();
  }
  async disconnect(peripheralId: string) {
    this.log(`disconnect ${peripheralId}`);
    this.connected.delete(peripheralId);
    this.failIfAsked('disconnect');
  }
  async refreshCache(peripheralId: string) {
    this.log(`refreshCache ${peripheralId}`);
    this.failIfAsked('refreshCache');
    return true;
  }
  async requestMTU(_peripheralId: string, mtu: number) {
    this.log(`requestMTU ${mtu}`);
    this.failIfAsked('requestMTU');
    return Math.min(mtu, this.mtuGranted);
  }
  async retrieveServices(peripheralId: string, services: string[] = []) {
    this.log(`retrieveServices ${services.join(',')}`);
    this.failIfAsked('retrieveServices');
    return { id: peripheralId, rssi: 0, advertising: {} };
  }
  async startNotification(_p: string, _s: string, characteristic: string) {
    this.log(`startNotification ${characteristic}`);
    const held = this.held.get('startNotification');
    if (held) await held;
    this.failIfAsked('startNotification');
  }
  async stopNotification(_p: string, _s: string, characteristic: string) {
    this.log(`stopNotification ${characteristic}`);
    this.failIfAsked('stopNotification');
  }
  async read(peripheralId: string, _s: string, _c: string) {
    this.readCount += 1;
    if (this.readError) {
      const error = this.readError;
      this.readError = undefined;
      throw error;
    }
    if (!this.connected.has(peripheralId)) throw 'Device disconnected';
    return this.fromRadio.shift() ?? [];
  }
  async write(
    peripheralId: string,
    _s: string,
    characteristic: string,
    data: number[],
    maxByteSize?: number,
  ) {
    if (!this.connected.has(peripheralId)) throw 'Device disconnected';
    const error = this.writeErrors.shift();
    if (error) throw error;
    this.writes.push({ peripheralId, characteristic, data, maxByteSize });
  }
  async scan(options: ScanOptions = {}) {
    this.log(`scan ${(options.serviceUUIDs ?? []).join(',')}`);
    this.failIfAsked('scan');
    for (const p of this.scanResults) this.discover.emit(p);
  }
  async stopScan() {
    this.log('stopScan');
    this.stopScanEvent.emit({});
  }

  onDiscoverPeripheral(cb: Listener<Peripheral>) {
    return this.discover.add(cb);
  }
  onStopScan(cb: Listener<{ status?: number }>) {
    return this.stopScanEvent.add(cb);
  }
  onDidUpdateValueForCharacteristic(cb: Listener<BleManagerDidUpdateValueForCharacteristicEvent>) {
    return this.valueUpdate.add(cb);
  }
  onDisconnectPeripheral(cb: Listener<BleDisconnectPeripheralEvent>) {
    return this.disconnectEvent.add(cb);
  }
  onDidUpdateState(cb: Listener<BleManagerDidUpdateStateEvent>) {
    return this.stateUpdate.add(cb);
  }
}

/** The one fake instance the mocked module exposes; reset it in beforeEach. */
export const fakeBle = new FakeBleManager();

export function resetFakeBle(): void {
  Object.assign(fakeBle, new FakeBleManager());
}

export const fakeBleManagerModule = { __esModule: true, ...types, default: fakeBle };
