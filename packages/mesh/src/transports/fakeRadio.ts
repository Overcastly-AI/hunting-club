/**
 * FakeRadio (FakeTransport.ts): a scripted Meshtastic radio that composes its parts
 * (fakeRadioParts.ts). What a test sets to script it are its own fields (RadioControls); its
 * settings and records live in its state (fakeRadioState.ts documents each), which the fields
 * and accessors below hand tests.
 */
import { encodeUtf8 } from '../runtime';
import { create } from '@bufbuild/protobuf';
import { Admin, Config, Mesh, Portnums } from '../protobufs';
import { BROADCAST_ADDR, encodeFromRadio, encodeRouting } from '../codec/radio';
import { encodeDeviceMetrics } from '../codec/telemetry';
import type { LatLon } from '../codec/appPort';
import type { LinkStatus, Transport, Unsubscribe } from '../transport';
import type { FakeAir } from './fakeAir';
import {
  radioControls,
  type AckMode,
  type AirPacket,
  type AirResult,
  type DeviceMetricsInit,
  type FakeRadioOptions,
  type FromRadioInit,
  type InjectedPacketFields,
  type MeshPacketInit,
  type RadioControls,
  type RxResult,
} from './fakeRadioTypes';
import { composeRadio, type RadioParts } from './fakeRadioParts';
import type { RadioState } from './fakeRadioState';

export class FakeRadio implements Transport, RadioControls {
  readonly nodeNum: number;
  readonly pki: boolean;
  readonly channels: RadioState['channels'];
  readonly config: RadioState['config'];
  readonly queueSize: number;
  readonly rateLimited: number[];
  readonly writes: Mesh.ToRadio[];
  readonly adminLog: Admin.AdminMessage[];
  readonly knownNodes: Map<number, Mesh.User>;
  readonly violations: string[];
  readonly modelReboots: boolean;

  firmwareVersion: string;
  ackMode: AckMode;
  sendQueueStatus: boolean;
  queueStatusRes: number;
  drainTxQueue: boolean;
  textRateLimitMs: number;
  /** Own DeviceMetrics sent in the config dump; injectOwnTelemetry updates it, like firmware's NodeDB. */
  deviceMetrics: DeviceMetricsInit | undefined;
  /**
   * Tests: a local admin write this returns true for is not applied and answered with an error
   * (a radio that failed the write). Not in adminLog.
   */
  refuseAdmin: ((admin: Admin.AdminMessage) => boolean) | undefined;
  /** The radio's own GPS fix (FakeRadioOptions.gps). */
  gps: LatLon | undefined;
  validTime: boolean;

  private readonly parts: RadioParts;
  private readonly state: RadioState;

  constructor(opts: FakeRadioOptions) {
    const controls = radioControls(opts);
    ({ firmwareVersion: this.firmwareVersion, ackMode: this.ackMode } = controls);
    ({ sendQueueStatus: this.sendQueueStatus, queueStatusRes: this.queueStatusRes } = controls);
    ({ drainTxQueue: this.drainTxQueue, textRateLimitMs: this.textRateLimitMs } = controls);
    ({ deviceMetrics: this.deviceMetrics, refuseAdmin: this.refuseAdmin } = controls);
    ({ gps: this.gps, validTime: this.validTime } = controls);
    this.parts = composeRadio(opts, {
      transmit: (air, p) => air.transmit(this, p),
      controls: this,
    });
    const state = (this.state = this.parts.state);
    ({ nodeNum: this.nodeNum, pki: this.pki, queueSize: this.queueSize } = state);
    ({ channels: this.channels, config: this.config, rateLimited: this.rateLimited } = state);
    ({ writes: this.writes, adminLog: this.adminLog, knownNodes: this.knownNodes } = state);
    ({ violations: this.violations, modelReboots: this.modelReboots } = state);
  }

  get user(): Mesh.User {
    return this.state.user;
  }
  set user(user: Mesh.User) {
    this.state.user = user;
  }

  get handshakes(): number {
    return this.state.handshakes;
  }
  set handshakes(count: number) {
    this.state.handshakes = count;
  }

  get editing(): boolean {
    return this.state.editing;
  }
  set editing(editing: boolean) {
    this.state.editing = editing;
  }

  get air(): FakeAir | undefined {
    return this.state.air;
  }
  set air(air: FakeAir | undefined) {
    this.state.air = air;
  }

  get reboots(): number {
    return this.state.reboots;
  }
  set reboots(count: number) {
    this.state.reboots = count;
  }

  get localPosition(): Mesh.Position | undefined {
    return this.state.localPosition;
  }
  set localPosition(position: Mesh.Position | undefined) {
    this.state.localPosition = position;
  }

  /** The TX queue's fill, for a test that lets it drain silently (no QueueStatus). */
  private set txInFlight(count: number) {
    this.state.txInFlight = count;
  }

  /** Region set, transmit on and a PRIMARY channel: stock firmware sends nothing otherwise. */
  get canTransmit(): boolean {
    return this.state.canTransmit;
  }

  get lora(): Config.Config_LoRaConfig {
    return this.state.lora;
  }

  get device(): Config.Config_DeviceConfig {
    return this.state.device;
  }

  get position(): Config.Config_PositionConfig {
    return this.state.position;
  }

  /** What decides whether two radios can hear each other: region, modem and frequency slot. */
  get airSlot(): string {
    return this.state.airSlot;
  }

  /** Index of our channel matching the given name + key, or -1. */
  channelIndexFor(name: string, psk: Uint8Array): number {
    return this.state.channelIndexFor(name, psk);
  }

  /**
   * Reboots: anything not saved is lost, the open transaction too, and the phone's link drops
   * and comes back (instantly, or after `rebootMs`).
   */
  reboot(): void {
    this.parts.admin.reboot();
  }

  connect(): Promise<void> {
    return this.parts.link.connect();
  }

  disconnect(): Promise<void> {
    return this.parts.link.disconnect();
  }

  write(bytes: Uint8Array): Promise<void> {
    return this.parts.link.write(bytes);
  }

  onFromRadio(cb: (bytes: Uint8Array) => void): Unsubscribe {
    return this.parts.link.onFromRadio(cb);
  }

  onStatus(cb: (status: LinkStatus) => void): Unsubscribe {
    return this.parts.link.onStatus(cb);
  }

  /** The BLE link drops (radio out of range, phone Bluetooth off...). */
  dropLink(): void {
    this.parts.link.drop();
  }

  /** The transport reconnects by itself (like a BLE auto-reconnect). */
  restoreLink(): void {
    this.parts.link.restore();
  }

  /** Called by FakeAir when a packet reaches this radio: whether it could decrypt it, and its reply. */
  receiveFromAir(p: AirPacket, hopLimit: number): RxResult {
    return this.parts.air.receive(p, hopLimit);
  }

  /** A text typed on the radio itself (its screen or canned messages), broadcast on `channel`. */
  sendFromDevice(text: string, channel = 0): AirResult {
    return this.parts.air.sendFromDevice(text, channel);
  }

  /**
   * Firmware's PositionModule tick: our position (GPS, else the phone's last) goes out on the
   * first channel with a non-zero position_precision. Returns whether it sent one.
   */
  broadcastOwnPosition(): boolean {
    return this.parts.air.broadcastOwnPosition();
  }

  /** Delivers a packet to the phone as if heard over the air. */
  injectPacket(packet: MeshPacketInit): void {
    this.parts.link.injectPacket(packet);
  }

  /** Delivers a decoded packet on any port. `requestId` goes into Data. */
  injectData(
    from: number,
    portnum: Portnums.PortNum | number,
    payload: Uint8Array,
    packet: InjectedPacketFields & { requestId?: number } = {},
  ): void {
    this.parts.link.injectData(from, portnum, payload, packet);
  }

  /** Sends any FromRadio frame to the phone. */
  injectFromRadio(init: FromRadioInit): void {
    this.parts.link.deliverRaw(encodeFromRadio(init));
  }

  /** Sends raw bytes to the phone (e.g. garbage or a frame from newer firmware). */
  injectRaw(bytes: Uint8Array): void {
    this.parts.link.deliverRaw(bytes);
  }

  /** Delivers a text message to the phone as if heard from `from`. */
  injectText(from: number, text: string, packet: InjectedPacketFields = {}): void {
    this.injectData(from, Portnums.PortNum.TEXT_MESSAGE_APP, encodeUtf8(text), packet);
  }

  /** Delivers a TELEMETRY_APP device-metrics packet as if heard from `from`. */
  injectTelemetry(
    from: number,
    metrics: DeviceMetricsInit,
    packet: InjectedPacketFields = {},
  ): void {
    this.injectData(from, Portnums.PortNum.TELEMETRY_APP, encodeDeviceMetrics(metrics), packet);
  }

  /**
   * This radio's own periodic telemetry for the phone (firmware's
   * DeviceTelemetryModule sends one about every minute while connected).
   * Also updates the metrics the next config dump reports.
   */
  injectOwnTelemetry(metrics: DeviceMetricsInit): void {
    this.deviceMetrics = metrics;
    this.injectTelemetry(this.nodeNum, metrics, { to: BROADCAST_ADDR });
  }

  /** Delivers a Routing ack (NONE) or nak for one of the phone's packets. */
  injectRouting(requestId: number, error: Mesh.Routing_Error, from = this.nodeNum): void {
    this.injectData(from, Portnums.PortNum.ROUTING_APP, encodeRouting(error), {
      id: this.state.nextId(),
      to: this.nodeNum,
      requestId,
    });
  }

  /** MeshPackets the phone has written so far. */
  sentPackets(): Mesh.MeshPacket[] {
    return this.writes
      .filter((w) => w.payloadVariant.case === 'packet')
      .map((w) => w.payloadVariant.value as Mesh.MeshPacket);
  }

  /** Nonces of every want_config_id the phone sent. */
  configNonces(): number[] {
    return this.writes
      .filter((w) => w.payloadVariant.case === 'wantConfigId')
      .map((w) => w.payloadVariant.value as number);
  }

  /**
   * New keys, as after a factory reset. Radios that heard the old key keep it (keys are pinned),
   * so their direct messages to us fail until they forget us.
   */
  regenerateKeys(publicKey: Uint8Array): void {
    this.state.user = create(Mesh.UserSchema, { ...this.state.user, publicKey });
  }

  /** Lets queued phone sends leave the TX queue (when drainTxQueue is false). */
  drainQueue(): void {
    this.parts.phone.drain();
  }
}
