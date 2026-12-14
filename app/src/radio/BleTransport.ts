import { MESHTASTIC_BLE, type Transport } from '@huntclub/mesh';
import BleManager, { BleState } from 'react-native-ble-manager';

import { classifyDisconnect, classifyError, type BleFailure } from './bleErrors';
import { ensureBleStarted, meshtasticHandshake, sameUuid } from './bleManager';
import {
  BLUETOOTH_DOWN,
  BLUETOOTH_OFF,
  CONNECT_CANCELLED,
  bleSettings,
  connectOptions,
  type BleSettings,
  type BleTransportOptions,
} from './bleTransportOptions';
import { BleLinkEvents } from './bleLinkEvents';
import { FromRadioReader } from './fromRadioReader';
import { ReconnectSchedule } from './reconnectSchedule';

/**
 * Meshtastic BLE link over react-native-ble-manager. Carries raw ToRadio /
 * FromRadio bytes (no serial framing); the protocol lives in MeshClient.
 *
 * Link setup: connect, request MTU 512 (Android), discover the Meshtastic
 * service, subscribe to fromNum, then drain fromRadio until an empty read.
 * fromRadio is drained again on every fromNum notify and after every write.
 * After a drop it reconnects with exponential backoff until `disconnect()`.
 * See docs/research/meshtastic.md §1.
 */
export class BleTransport extends BleLinkEvents implements Transport {
  readonly peripheralId: string;
  private readonly settings: BleSettings;

  /** The app wants a link (between connect() and disconnect()). */
  private wanted = false;
  /** Link has been up at least once since connect(). */
  private everConnected = false;
  private linkUp = false;
  private attempting = false;
  /** Bumped to abandon the attempt in flight (Bluetooth went off under it). */
  private attemptGeneration = 0;
  /** Bluetooth was last reported off (BLUETOOTH_DOWN): nothing is tried until it is back on. */
  private bluetoothDown = false;
  private readonly reconnect: ReconnectSchedule;
  private gatt133Count = 0;
  /** Writes failed in a row on this link. */
  private writeFailures = 0;
  private readonly reader: FromRadioReader;
  private nativeSubscriptions: { remove(): void }[] = [];

  constructor(opts: BleTransportOptions) {
    super();
    this.peripheralId = opts.peripheralId;
    this.settings = bleSettings(opts);
    this.reconnect = new ReconnectSchedule(
      this.settings,
      () => this.wanted,
      (e) => this.emit('reconnecting', e),
    );
    this.reader = new FromRadioReader({
      peripheralId: this.peripheralId,
      isLinkUp: () => this.linkUp,
      onBytes: (bytes) => this.emit('fromRadio', bytes),
      onError: (error) => this.noteFailure(classifyError(error)),
    });
  }

  /** Android: the MTU the radio accepted on the last connect. */
  negotiatedMtu: number | undefined;

  /**
   * Resolves once the link is up. Rejects if the first attempt fails; with
   * `retryFirstConnect` the transport keeps retrying in the background anyway.
   * Rejects with CONNECT_CANCELLED when `disconnect()` comes before the link is up, so a caller
   * never takes a cancelled connect for a link (the same on iOS and Android).
   * Once connected, drops are always retried until `disconnect()`.
   */
  async connect(): Promise<void> {
    if (this.wanted && (this.linkUp || this.attempting)) return;
    this.wanted = true;
    this.everConnected = false;
    this.reconnect.attempt = 0;
    this.subscribeNative();
    await this.attempt();
  }

  async write(toRadio: Uint8Array): Promise<void> {
    if (!this.linkUp) throw new Error('Radio is not connected');
    try {
      await BleManager.write(
        this.peripheralId,
        MESHTASTIC_BLE.serviceUuid,
        MESHTASTIC_BLE.toRadioUuid,
        Array.from(toRadio),
        // One write must be one ToRadio: never let the library split it.
        MESHTASTIC_BLE.maxToFromRadioSize,
      );
    } catch (error) {
      this.noteFailure(classifyError(error));
      this.noteWriteFailure();
      throw error;
    }
    this.writeFailures = 0;
    void this.reader.drain();
  }

  /**
   * The same on iOS and Android: a link whose writes keep failing while it says it is up (Android
   * GATT 133, an iOS write that times out) is dropped and connected again with the usual backoff,
   * so the radio gets a fresh handshake and the send queue moves (MeshClient retries meanwhile).
   */
  private noteWriteFailure(): void {
    if (!this.linkUp) return;
    this.writeFailures += 1;
    if (this.writeFailures < this.settings.writeFailureThreshold) return;
    this.writeFailures = 0;
    this.linkUp = false;
    this.setStatus('disconnected');
    void BleManager.disconnect(this.peripheralId).catch(() => undefined);
    this.scheduleReconnect();
  }

  async disconnect(): Promise<void> {
    this.wanted = false;
    this.reconnect.clear();
    const wasUp = this.linkUp;
    this.linkUp = false;
    this.unsubscribeNative();
    if (wasUp) {
      await BleManager.stopNotification(
        this.peripheralId,
        MESHTASTIC_BLE.serviceUuid,
        MESHTASTIC_BLE.fromNumUuid,
      ).catch(() => undefined);
    }
    await BleManager.disconnect(this.peripheralId).catch(() => undefined);
    this.setStatus('disconnected');
  }

  // ---- Link setup ----

  private async attempt(): Promise<void> {
    const generation = ++this.attemptGeneration;
    /** Bluetooth went off during this attempt: the one made when it is back on takes over. */
    const abandoned = () => generation !== this.attemptGeneration;
    /**
     * Stops an attempt Bluetooth went off under (its catch leaves the link to the next one), or
     * one disconnect() came during (disconnect() has already taken the link down).
     */
    const stillCurrent = () => {
      if (abandoned()) throw new Error(BLUETOOTH_OFF);
      if (!this.wanted) throw new Error(CONNECT_CANCELLED);
    };
    /** The radio took the connect: a failure after it must let the link go again. */
    let linked = false;
    this.attempting = true;
    this.setStatus('connecting');
    try {
      await ensureBleStarted();
      // A transport made while Bluetooth is off never heard it go off: ask. iOS would hold a
      // connect made now forever, without an answer.
      const state = await BleManager.checkState().catch(() => undefined);
      stillCurrent();
      this.stopIfBluetoothDown(state);
      if (this.settings.platform === 'android' && this.gatt133Count > 0) {
        // A stale GATT cache is the usual cause of status 133.
        await BleManager.refreshCache(this.peripheralId).catch(() => undefined);
      }
      await BleManager.connect(
        this.peripheralId,
        connectOptions(this.settings.platform, this.everConnected),
      );
      linked = true;
      stillCurrent();
      this.negotiatedMtu = await meshtasticHandshake(this.peripheralId, this.settings.platform);
      stillCurrent();
      this.linkReady();
    } catch (error) {
      // A radio takes one phone at a time: a link left up after a failed handshake (services or
      // notifications refused) would hold its slot, on iOS and Android alike. Not when abandoned:
      // a newer attempt may already be linking the same radio.
      if (linked && !abandoned()) {
        await BleManager.disconnect(this.peripheralId).catch(() => undefined);
      }
      // Abandoned (Bluetooth off) or cancelled (disconnect()): the failure is not this attempt's.
      if (!abandoned() && this.wanted) this.attemptFailed(error);
      throw error;
    } finally {
      if (!abandoned()) this.attempting = false;
    }
  }

  /** Bluetooth is off (checkState): the attempt stops, and waits for it to come back on. */
  private stopIfBluetoothDown(state: BleState | undefined): void {
    if (state === undefined || !BLUETOOTH_DOWN.has(state)) return;
    this.bluetoothDown = true;
    throw new Error(BLUETOOTH_OFF);
  }

  /** The link is up: the fromRadio drain starts. */
  private linkReady(): void {
    this.linkUp = true;
    this.everConnected = true;
    this.reconnect.attempt = 0;
    this.gatt133Count = 0;
    this.writeFailures = 0;
    this.setStatus('connected');
    void this.reader.drain();
  }

  /** An attempt failed: retried after a drop (or with retryFirstConnect), else given up. */
  private attemptFailed(error: unknown): void {
    this.linkUp = false;
    this.noteFailure(classifyError(error));
    this.setStatus('disconnected');
    if (this.wanted && (this.everConnected || this.settings.retryFirstConnect)) {
      this.scheduleReconnect();
    } else {
      this.wanted = false;
      this.unsubscribeNative();
    }
  }

  /**
   * Bluetooth went off (or iOS is resetting it). A link that was up is down; an attempt in flight
   * is abandoned, since iOS never answers a connect it dropped, and would otherwise hold off every
   * later attempt. The next one starts when Bluetooth is back on (or a retry comes due after it).
   */
  private onBluetoothDown(): void {
    this.bluetoothDown = true;
    const dropped = this.linkUp || this.attempting;
    if (this.attempting) {
      this.attemptGeneration += 1;
      this.attempting = false;
    }
    this.linkUp = false;
    if (!dropped || !this.wanted) return;
    this.setStatus('disconnected');
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    this.reconnect.schedule(() => {
      if (!this.wanted || this.linkUp || this.attempting || this.bluetoothDown) return;
      // Failures are already handled (and the next retry scheduled) inside attempt().
      this.attempt().catch(() => undefined);
    });
  }

  private noteFailure(failure: BleFailure): void {
    if (failure === 'gatt133') {
      this.gatt133Count += 1;
      if (this.gatt133Count === this.settings.gatt133Threshold) {
        this.emit('repairNeeded', { reason: 'gatt133' });
      }
    } else if (failure === 'auth') {
      this.emit('repairNeeded', { reason: 'auth' });
    }
  }

  // ---- Native events ----

  private subscribeNative(): void {
    if (this.nativeSubscriptions.length > 0) return;
    this.nativeSubscriptions = [
      BleManager.onDidUpdateValueForCharacteristic((e) => {
        if (
          e.peripheral === this.peripheralId &&
          sameUuid(e.characteristic, MESHTASTIC_BLE.fromNumUuid)
        ) {
          void this.reader.drain();
        }
      }),
      BleManager.onDisconnectPeripheral((e) => {
        if (e.peripheral !== this.peripheralId) return;
        this.noteFailure(classifyDisconnect(e));
        if (!this.linkUp) return; // A failed attempt handles its own retry.
        this.linkUp = false;
        this.setStatus('disconnected');
        this.scheduleReconnect();
      }),
      BleManager.onDidUpdateState((e) => {
        if (BLUETOOTH_DOWN.has(e.state)) {
          this.onBluetoothDown();
          return;
        }
        if (e.state === BleState.On) this.bluetoothDown = false;
        // Bluetooth switched back on: retry now instead of waiting out the backoff.
        if (e.state === BleState.On && this.wanted && !this.linkUp && !this.attempting) {
          this.reconnect.clear();
          this.attempt().catch(() => undefined);
        }
      }),
    ];
  }

  private unsubscribeNative(): void {
    for (const s of this.nativeSubscriptions) s.remove();
    this.nativeSubscriptions = [];
  }
}
