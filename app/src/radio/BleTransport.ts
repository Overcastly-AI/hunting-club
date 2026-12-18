import { MESHTASTIC_BLE, type LinkStatus, type Transport, type Unsubscribe } from '@huntclub/mesh';
import BleManager, { BleState } from 'react-native-ble-manager';

import { ensureBleStarted, meshtasticHandshake } from './bleManager';
import {
  BLUETOOTH_DOWN,
  BLUETOOTH_OFF,
  CONNECT_CANCELLED,
  bleSettings,
  connectOptions,
  type BleSettings,
  type BleTransportOptions,
} from './bleTransportOptions';
import type { BleDisconnectInfo } from './bleErrors';
import { BleLinkEvents, type BleTransportEvents } from './bleLinkEvents';
import { FromRadioReader } from './fromRadioReader';
import { ReconnectSchedule } from './reconnectSchedule';
import { RepairWatch } from './repairWatch';
import { RadioWatch } from './radioWatch';
import { ToRadioWriter } from './toRadioWriter';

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
export class BleTransport implements Transport {
  readonly peripheralId: string;
  /** What the link tells the app: bytes from the radio, its status and the link events. */
  private readonly events = new BleLinkEvents();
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
  private readonly repair: RepairWatch;
  private readonly reader: FromRadioReader;
  private readonly writer: ToRadioWriter;
  /** The radio's native events, between connect() and disconnect() (or giving up). */
  private readonly watch: RadioWatch;

  constructor(opts: BleTransportOptions) {
    this.peripheralId = opts.peripheralId;
    this.settings = bleSettings(opts);
    this.reconnect = new ReconnectSchedule(
      this.settings,
      () => this.wanted,
      (e) => this.events.notify('reconnecting', e),
    );
    this.reader = new FromRadioReader({
      peripheralId: this.peripheralId,
      isLinkUp: () => this.linkUp,
      onBytes: (bytes) => this.events.notify('fromRadio', bytes),
      onError: (error) => this.repair.noteError(error),
    });
    this.repair = new RepairWatch({
      gatt133Threshold: this.settings.gatt133Threshold,
      repairNeeded: (reason) => this.events.notify('repairNeeded', { reason }),
    });
    this.writer = new ToRadioWriter({
      peripheralId: this.peripheralId,
      writeFailureThreshold: this.settings.writeFailureThreshold,
      isLinkUp: () => this.linkUp,
      onError: (error) => this.repair.noteError(error),
      onStuck: () => this.dropStuckLink(),
    });
    this.watch = new RadioWatch(this.peripheralId, {
      fromNum: () => void this.reader.drain(),
      disconnected: (e) => this.onRadioDisconnected(e),
      bluetoothState: (state) => this.onBluetoothState(state),
    });
  }

  /** Android: the MTU the radio accepted on the last connect. */
  negotiatedMtu: number | undefined;

  get linkStatus(): LinkStatus {
    return this.events.linkStatus;
  }

  // ---- Events ----

  onFromRadio(cb: (bytes: Uint8Array) => void): Unsubscribe {
    return this.events.on('fromRadio', cb);
  }

  onStatus(cb: (status: LinkStatus) => void): Unsubscribe {
    return this.events.on('status', cb);
  }

  /** Beyond the Transport interface: a reconnect is scheduled after a drop. */
  onReconnecting(cb: (e: BleTransportEvents['reconnecting']) => void): Unsubscribe {
    return this.events.on('reconnecting', cb);
  }

  /** Beyond the Transport interface: the radio must be forgotten and paired again. */
  onRepairNeeded(cb: (e: BleTransportEvents['repairNeeded']) => void): Unsubscribe {
    return this.events.on('repairNeeded', cb);
  }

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
    this.watch.start();
    await this.attempt();
  }

  async write(toRadio: Uint8Array): Promise<void> {
    if (!this.linkUp) throw new Error('Radio is not connected');
    await this.writer.write(toRadio);
    void this.reader.drain();
  }

  /** Writes keep failing on a link that says it is up: dropped, and connected again with backoff. */
  private dropStuckLink(): void {
    this.linkUp = false;
    this.events.setStatus('disconnected');
    void BleManager.disconnect(this.peripheralId).catch(() => undefined);
    this.scheduleReconnect();
  }

  async disconnect(): Promise<void> {
    this.wanted = false;
    this.reconnect.clear();
    const wasUp = this.linkUp;
    this.linkUp = false;
    this.watch.stop();
    if (wasUp) {
      await BleManager.stopNotification(
        this.peripheralId,
        MESHTASTIC_BLE.serviceUuid,
        MESHTASTIC_BLE.fromNumUuid,
      ).catch(() => undefined);
    }
    await BleManager.disconnect(this.peripheralId).catch(() => undefined);
    this.events.setStatus('disconnected');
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
    this.events.setStatus('connecting');
    try {
      await ensureBleStarted();
      // A transport made while Bluetooth is off never heard it go off: ask. iOS would hold a
      // connect made now forever, without an answer.
      const state = await BleManager.checkState().catch(() => undefined);
      stillCurrent();
      this.stopIfBluetoothDown(state);
      if (this.settings.platform === 'android' && this.repair.hasGatt133) {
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
    this.repair.linkUp();
    this.writer.linkUp();
    this.events.setStatus('connected');
    void this.reader.drain();
  }

  /** An attempt failed: retried after a drop (or with retryFirstConnect), else given up. */
  private attemptFailed(error: unknown): void {
    this.linkUp = false;
    this.repair.noteError(error);
    this.events.setStatus('disconnected');
    if (this.wanted && (this.everConnected || this.settings.retryFirstConnect)) {
      this.scheduleReconnect();
    } else {
      this.wanted = false;
      this.watch.stop();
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
    this.events.setStatus('disconnected');
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    this.reconnect.schedule(() => {
      if (!this.wanted || this.linkUp || this.attempting || this.bluetoothDown) return;
      // Failures are already handled (and the next retry scheduled) inside attempt().
      this.attempt().catch(() => undefined);
    });
  }

  // ---- Native events ----

  private onRadioDisconnected(e: BleDisconnectInfo): void {
    this.repair.noteDisconnect(e);
    if (!this.linkUp) return; // A failed attempt handles its own retry.
    this.linkUp = false;
    this.events.setStatus('disconnected');
    this.scheduleReconnect();
  }

  private onBluetoothState(state: BleState): void {
    if (BLUETOOTH_DOWN.has(state)) {
      this.onBluetoothDown();
      return;
    }
    if (state === BleState.On) this.bluetoothDown = false;
    // Bluetooth switched back on: retry now instead of waiting out the backoff.
    if (state === BleState.On && this.wanted && !this.linkUp && !this.attempting) {
      this.reconnect.clear();
      this.attempt().catch(() => undefined);
    }
  }
}
