/**
 * Test doubles for the radio link. No real radio is available to agents, so
 * MeshClient is tested against:
 *
 * - FakeRadio: a scripted Meshtastic radio that implements Transport. It
 *   answers want_config_id with a config dump, answers each phone send with
 *   QueueStatus and a Routing ack/nak, applies local AdminMessages, and can
 *   inject arbitrary FromRadio frames or received packets.
 * - FakeAir: an in-memory "air" shared by several FakeRadios, so two clients
 *   can text each other. It only delivers to radios with a matching channel
 *   (name + key) and can inject duplicate rebroadcasts, the way relays do.
 *
 * Direct messages follow firmware 2.5+ (src/mesh/Router.cpp, ReliableRouter.cpp): they are
 * encrypted to the destination's public key from its NodeInfo, whatever channel either radio is
 * on. The sender's radio refuses one when it has no key for the destination
 * (PKI_SEND_FAIL_PUBLIC_KEY, as the QueueStatus result and a Routing reply). The destination
 * answers on its primary channel: an ack, PKI_UNKNOWN_PUBKEY when it has no key for the sender
 * (the sender's radio then sends it its NodeInfo), or NO_CHANNEL when it cannot read it (an old
 * key, or a direct text that was not public-key encrypted). A reply the sender cannot read ends
 * in MAX_RETRANSMIT. Keys are pinned: a NodeInfo never replaces a key a radio already holds.
 *
 * Settings follow stock AdminModule semantics (src/modules/AdminModule.cpp, Channels.cpp):
 * - set_config replaces a whole sub-config and set_channel a whole channel; firmware fixes up
 *   what it must (LoRa custom modem fields, a NodeInfo interval under the minimum) and demotes
 *   any other PRIMARY when a new one is set.
 * - Inside begin_edit_settings, changes live in RAM until commit_edit_settings saves them; the
 *   commit drops BLE and reboots. A reboot loses anything unsaved. Outside a transaction each
 *   change saves at once; a changed owner or a config that needs it reboots
 *   FIRMWARE_REBOOT_DELAY_MS later (BLE stays up meanwhile), and set_channel never reboots.
 * - Anything firmware would refuse or silently change is recorded in `violations`.
 * - A radio transmits only with a region, tx_enabled and a PRIMARY channel, and two radios hear
 *   each other only on the same region, preset and frequency slot (the primary's name).
 * - Positions: the radio broadcasts its own (GPS, or the phone's last one) on the first channel
 *   with a non-zero position_precision, and none when every channel has 0.
 *
 * Everything is delivered asynchronously on the microtask queue (no timers, except a delayed
 * reboot), so tests can drive time with Jest fake timers.
 */
import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { Admin, Channel, Config, Mesh, Portnums, Telemetry } from '../protobufs';
import { promised } from '@huntclub/shared';
import { PORT } from '../codec/ports';
import {
  BROADCAST_ADDR,
  DEFAULT_HOP_LIMIT,
  PUBLIC_KEY_BYTES,
  RADIO_TX_QUEUE_SIZE,
  decodeAdmin,
  decodeToRadio,
  nodeId,
  encodeFromRadio,
  encodeRouting,
} from '../codec/radio';
import {
  DEFAULT_CHANNEL_NAME,
  MAX_CHANNELS,
  MAX_CHANNEL_NAME_BYTES,
  VALID_PSK_LENGTHS,
  channelHash,
  defaultLoRaConfig,
  expandPsk,
  type ChannelSettings,
} from '../codec/channelUrl';
import { encodeDeviceMetrics } from '../codec/telemetry';
import type { LinkStatus, Transport, Unsubscribe } from '../transport';
import {
  FIRMWARE_MAX_HOP_LIMIT,
  FIRMWARE_NODE_INFO_BROADCAST_SECS,
  FIRMWARE_REBOOT_DELAY_MS,
  FIRMWARE_TEXT_RATE_LIMIT_MS,
} from '../firmware';
import { RECOMMENDED_POSITION_CONFIG } from '../provisioning';
import type { LatLon } from '../codec/appPort';
import { FIRMWARE_ERRNO } from '../delivery';
import { bytesEqual, encodeUtf8 } from '../runtime';

type FromRadioInit = MessageInitShape<typeof Mesh.FromRadioSchema>;
type MeshPacketInit = MessageInitShape<typeof Mesh.MeshPacketSchema>;
type DeviceMetricsInit = MessageInitShape<typeof Telemetry.DeviceMetricsSchema>;

/** Header fields a test may set on an injected packet. */
export interface InjectedPacketFields {
  id?: number;
  to?: number;
  channel?: number;
  hopStart?: number;
  hopLimit?: number;
  rxTime?: number;
  /** What our radio measured (dB, dBm). */
  rxSnr?: number;
  rxRssi?: number;
}

/** How the fake radio answers a phone-originated packet that asked for an ack. */
export type AckMode =
  /** Behave like firmware: ack if someone on the air (or, with no air, anyone) could hear it. */
  | 'auto'
  /** Never answer (to test ack timeouts). */
  | 'none'
  /** Always answer with MAX_RETRANSMIT. */
  | 'nak';

export interface FakeRadioOptions {
  nodeNum: number;
  longName?: string;
  shortName?: string;
  firmwareVersion?: string;
  /**
   * Channels, primary first. Defaults to one channel named "Test" with a fixed 32-byte key and
   * no position sharing (the hunt radio profile while checked out).
   */
  channels?: ChannelSettings[];
  lora?: Config.Config_LoRaConfig;
  ackMode?: AckMode;
  /** Send QueueStatus for each phone send (firmware 2.x does). Default true. */
  sendQueueStatus?: boolean;
  /** QueueStatus.res to report for phone sends (non-zero = rejected). Default 0. */
  queueStatusRes?: number;
  /** Radio TX queue size. Default RADIO_TX_QUEUE_SIZE. */
  queueSize?: number;
  /** When false, packets sent by the phone are accepted but the TX queue never drains (to test back-pressure). */
  drainTxQueue?: boolean;
  /**
   * Drop a text from the phone that comes this soon after the last accepted
   * one on the connection, like stock firmware. Default
   * FIRMWARE_TEXT_RATE_LIMIT_MS; 0 turns it off.
   */
  textRateLimitMs?: number;
  /** This radio's own DeviceMetrics in its config-dump NodeInfo. Default: none (as before telemetry runs). */
  deviceMetrics?: DeviceMetricsInit;
  /**
   * Public-key direct messages, as firmware 2.5+ does (default true). False: an older radio
   * with no keys, whose direct messages are encrypted with the channel key.
   */
  pki?: boolean;
  /** This radio's public key. Default: fakePublicKey(nodeNum). */
  publicKey?: Uint8Array;
  /** Device config at boot (default: CLIENT, NodeInfo every 3 h). */
  device?: MessageInitShape<typeof Config.Config_DeviceConfigSchema>;
  /**
   * Position config at boot (default: the hunt profile's RECOMMENDED_POSITION_CONFIG, GPS pins
   * 34/12). With the other defaults, a radio the app has already set up: applying the profile
   * writes nothing until check-in.
   */
  position?: MessageInitShape<typeof Config.Config_PositionConfigSchema>;
  /**
   * The radio's own GPS fix. Undefined: no GPS fix (or no GPS); a radio built with
   * `gpsPresent: false` reports gps_mode NOT_PRESENT, as firmware does when it finds none.
   */
  gps?: LatLon;
  gpsPresent?: boolean;
  /**
   * The radio knows the time (GPS, or set by a phone). False: packets it hears carry rx_time 0
   * and its positions no time, like a radio with no GPS that no phone has set the clock on.
   */
  validTime?: boolean;
  /**
   * Reboot like firmware when settings need it (default true). The reboot itself is instant
   * (the link comes back on the next microtask) unless `rebootMs` is set.
   */
  reboots?: boolean;
  rebootMs?: number;
}

/** Firmware's NodeDB::installDefaultConfig node-info interval (3 h). */
const DEFAULT_DEVICE: MessageInitShape<typeof Config.Config_DeviceConfigSchema> = {
  role: Config.Config_DeviceConfig_Role.CLIENT,
  nodeInfoBroadcastSecs: FIRMWARE_NODE_INFO_BROADCAST_SECS.default,
};

/** What a radio keeps in flash (restored on reboot). */
interface SavedState {
  channels: (Channel.Channel | undefined)[];
  config: Record<string, Config.Config['payloadVariant']['value']>;
  longName: string;
  shortName: string;
}

/** A radio's reply to a packet addressed to it, and the channel it goes out on. */
interface AirReply {
  error: Mesh.Routing_Error;
  channel: { name: string; psk: Uint8Array };
}

/** What one radio made of a packet it heard. */
interface RxResult {
  /** It could decrypt it. */
  heard: boolean;
  /** Its Routing reply, for a want_ack packet addressed to it. */
  reply?: AirReply;
}

/** What the air did with a transmission. */
export interface AirResult {
  /** Radios that could decrypt it. */
  heard: number[];
  /** Routing replies by the node that sent them. */
  replies: Map<number, AirReply>;
}

interface AirPacket {
  from: number;
  to: number;
  id: number;
  hopStart: number;
  wantAck: boolean;
  channel: { name: string; psk: Uint8Array };
  data: Mesh.Data;
  /** A direct message encrypted to `recipientKey` by the radio holding `senderKey`. */
  pki?: { senderKey: Uint8Array; recipientKey: Uint8Array };
}

/** QueueStatus.res the fake reports when its TX queue is full (firmware's ERRNO_UNKNOWN). */
export const QUEUE_FULL_RES = FIRMWARE_ERRNO.unknown;

/** Ports firmware never public-key encrypts, even to one node (Router::perhapsEncode). */
const PKI_EXEMPT_PORTS: readonly number[] = [
  Portnums.PortNum.NODEINFO_APP,
  Portnums.PortNum.ROUTING_APP,
  Portnums.PortNum.POSITION_APP,
  Portnums.PortNum.TRACEROUTE_APP,
];

/** A deterministic stand-in for a radio's Curve25519 public key. */
export function fakePublicKey(seed: number): Uint8Array {
  return Uint8Array.from(
    { length: PUBLIC_KEY_BYTES },
    (_, i) => (seed >>> (8 * (i % 4))) ^ (i * 29),
  );
}

const hasKey = (key: Uint8Array | undefined): key is Uint8Array => key?.length === PUBLIC_KEY_BYTES;

/** A stock radio's default channel: LongFast, the public 1-byte default key. */
export const STOCK_DEFAULT_CHANNEL: ChannelSettings = create(Channel.ChannelSettingsSchema, {
  name: '',
  psk: Uint8Array.of(1),
});

/**
 * A stock radio's position settings (firmware defaults: GPS on, a position every 15 min, smart
 * broadcast off), for a radio the app has not set up yet.
 */
export const STOCK_POSITION_CONFIG: Readonly<
  MessageInitShape<typeof Config.Config_PositionConfigSchema>
> = {
  gpsMode: Config.Config_PositionConfig_GpsMode.ENABLED,
  positionBroadcastSecs: 900,
  positionBroadcastSmartEnabled: false,
};

export const TEST_PSK = Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 3) & 0xff);

export class FakeRadio implements Transport {
  readonly nodeNum: number;
  /** Our node info; other radios on the air hold this object until they hear a new one. */
  user: Mesh.User;
  /** Firmware 2.5+ public-key direct messages (FakeRadioOptions.pki). */
  readonly pki: boolean;
  firmwareVersion: string;
  readonly channels: (Channel.Channel | undefined)[] = [];
  readonly config: Record<string, Config.Config['payloadVariant']['value']> = {};
  ackMode: AckMode;
  sendQueueStatus: boolean;
  queueStatusRes: number;
  readonly queueSize: number;
  drainTxQueue: boolean;
  textRateLimitMs: number;
  /** Own DeviceMetrics sent in the config dump; injectOwnTelemetry updates it, like firmware's NodeDB. */
  deviceMetrics: DeviceMetricsInit | undefined;
  /** Texts from the phone this radio dropped for coming too soon (as firmware logs "Rate limit portnum 1"). */
  readonly rateLimited: number[] = [];

  /** Every ToRadio the phone wrote, decoded, in order. */
  readonly writes: Mesh.ToRadio[] = [];
  /** AdminMessages applied to this radio, in order. */
  readonly adminLog: Admin.AdminMessage[] = [];
  /**
   * Tests: a local admin write this returns true for is not applied and answered with an error
   * (a radio that failed the write). Not in adminLog.
   */
  refuseAdmin: ((admin: Admin.AdminMessage) => boolean) | undefined;
  /** Nodes this radio has heard of (included in the config dump). */
  readonly knownNodes = new Map<number, Mesh.User>();
  /** Number of want_config_id requests answered. */
  handshakes = 0;
  editing = false;
  air: FakeAir | undefined;
  /** Settings firmware would refuse or silently change (never channel keys). Tests expect []. */
  readonly violations: string[] = [];
  /** Reboots so far. */
  reboots = 0;
  /** The radio's own GPS fix (FakeRadioOptions.gps). */
  gps: LatLon | undefined;
  /** The position firmware shares: GPS, else the phone's last (PositionModule). */
  localPosition: Mesh.Position | undefined;
  validTime: boolean;
  readonly modelReboots: boolean;
  private readonly rebootMs: number | undefined;
  private readonly gpsPresent: boolean;
  private saved!: SavedState;
  private rebootTimer: ReturnType<typeof setTimeout> | undefined;

  private connected = false;
  private configured = false;
  private txInFlight = 0;
  private readonly statusListeners = new Set<(s: LinkStatus) => void>();
  private readonly fromRadioListeners = new Set<(b: Uint8Array) => void>();
  /** Packets received while the phone was away; replayed after the next config dump. */
  private readonly pendingForPhone: Uint8Array[] = [];
  private outbox: Uint8Array[] = [];
  private flushScheduled = false;
  /** Packet ids this radio makes up (its own packets, and replies it reports for others). */
  private nextPacketId: number;
  /** When the last text from the phone was accepted, on this connection. */
  private lastPhoneTextAt: number | undefined;
  private readonly answeredRequests = new Set<string>();

  constructor(opts: FakeRadioOptions) {
    this.nodeNum = opts.nodeNum >>> 0;
    // Each radio its own id range, so a reply it reports for another node never repeats a packet
    // id that node used itself (phones drop a repeat of (from, id) as a duplicate).
    this.nextPacketId = (((this.nodeNum & 0xff) << 20) | 0x1000) >>> 0;
    this.pki = opts.pki ?? true;
    this.user = create(Mesh.UserSchema, {
      id: nodeId(this.nodeNum),
      longName: opts.longName ?? `Node ${this.nodeNum.toString(16)}`,
      shortName: opts.shortName ?? this.nodeNum.toString(16).slice(-4),
      ...(this.pki ? { publicKey: opts.publicKey ?? fakePublicKey(this.nodeNum) } : {}),
    });
    this.firmwareVersion = opts.firmwareVersion ?? '2.7.26.54e0d8d';
    this.ackMode = opts.ackMode ?? 'auto';
    this.sendQueueStatus = opts.sendQueueStatus ?? true;
    this.queueStatusRes = opts.queueStatusRes ?? 0;
    this.queueSize = opts.queueSize ?? RADIO_TX_QUEUE_SIZE;
    this.drainTxQueue = opts.drainTxQueue ?? true;
    this.textRateLimitMs = opts.textRateLimitMs ?? FIRMWARE_TEXT_RATE_LIMIT_MS;
    this.deviceMetrics = opts.deviceMetrics;

    const chans = opts.channels ?? [
      create(Channel.ChannelSettingsSchema, { name: 'Test', psk: TEST_PSK }),
    ];
    for (let i = 0; i < MAX_CHANNELS; i++) {
      const s = chans[i];
      this.channels[i] = create(Channel.ChannelSchema, {
        index: i,
        role: s
          ? i === 0
            ? Channel.Channel_Role.PRIMARY
            : Channel.Channel_Role.SECONDARY
          : Channel.Channel_Role.DISABLED,
        ...(s ? { settings: s } : {}),
      });
    }
    this.config.lora = opts.lora ?? defaultLoRaConfig();
    this.config.device = create(Config.Config_DeviceConfigSchema, opts.device ?? DEFAULT_DEVICE);
    this.gpsPresent = opts.gpsPresent ?? true;
    this.config.position = create(Config.Config_PositionConfigSchema, {
      ...RECOMMENDED_POSITION_CONFIG,
      rxGpio: 34,
      txGpio: 12,
      ...opts.position,
    });
    if (!this.gpsPresent) {
      this.config.position.gpsMode = Config.Config_PositionConfig_GpsMode.NOT_PRESENT;
    }
    this.gps = opts.gps;
    this.validTime = opts.validTime ?? true;
    this.modelReboots = opts.reboots ?? true;
    this.rebootMs = opts.rebootMs;
    this.save();
  }

  // ---- Firmware state (flash, reboots, what it can transmit) ----

  /** Region set, transmit on and a PRIMARY channel: stock firmware sends nothing otherwise. */
  get canTransmit(): boolean {
    const lora = this.lora;
    return (
      lora.region !== Config.Config_LoRaConfig_RegionCode.UNSET &&
      lora.txEnabled &&
      this.channels.some((c) => c?.role === Channel.Channel_Role.PRIMARY && c.settings)
    );
  }

  get lora(): Config.Config_LoRaConfig {
    return this.config.lora as Config.Config_LoRaConfig;
  }

  get device(): Config.Config_DeviceConfig {
    return this.config.device as Config.Config_DeviceConfig;
  }

  get position(): Config.Config_PositionConfig {
    return this.config.position as Config.Config_PositionConfig;
  }

  /** What decides whether two radios can hear each other: region, modem and frequency slot. */
  get airSlot(): string {
    const l = this.lora;
    const primary = this.channels.find((c) => c?.role === Channel.Channel_Role.PRIMARY);
    const modem = l.usePreset
      ? `p${l.modemPreset}`
      : `c${l.bandwidth}/${l.spreadFactor}/${l.codingRate}`;
    const slot = l.overrideFrequency
      ? `f${l.overrideFrequency}`
      : l.channelNum
        ? `n${l.channelNum}`
        : `h${primary?.settings?.name || (l.usePreset ? `preset${l.modemPreset}` : '')}`;
    return `${l.region}/${modem}/${slot}`;
  }

  private save(): void {
    this.saved = {
      channels: this.channels.map((c) => c && create(Channel.ChannelSchema, c)),
      config: Object.fromEntries(Object.entries(this.config).map(([k, v]) => [k, v])),
      longName: this.user.longName,
      shortName: this.user.shortName,
    };
  }

  /**
   * Reboots: anything not saved is lost, the open transaction too, and the phone's link drops
   * and comes back (instantly, or after `rebootMs`).
   */
  reboot(): void {
    if (this.rebootTimer !== undefined) clearTimeout(this.rebootTimer);
    this.rebootTimer = undefined;
    this.reboots++;
    this.editing = false;
    this.saved.channels.forEach(
      (c, i) => (this.channels[i] = c && create(Channel.ChannelSchema, c)),
    );
    for (const k of Object.keys(this.config)) delete this.config[k];
    Object.assign(this.config, this.saved.config);
    this.user = create(Mesh.UserSchema, {
      ...this.user,
      longName: this.saved.longName,
      shortName: this.saved.shortName,
    });
    if (!this.gpsPresent) {
      // Firmware finds no GPS at boot again.
      this.config.position = create(Config.Config_PositionConfigSchema, {
        ...this.position,
        gpsMode: Config.Config_PositionConfig_GpsMode.NOT_PRESENT,
      });
    }
    this.dropLink();
    const back = () => this.restoreLink();
    if (this.rebootMs === undefined) void Promise.resolve().then(back);
    else setTimeout(back, this.rebootMs);
  }

  /** Firmware's AdminModule::reboot(DEFAULT_REBOOT_SECONDS): BLE stays up until then. */
  private scheduleReboot(dropBle: boolean): void {
    if (!this.modelReboots) return;
    if (dropBle) {
      // disableBluetooth(), then the reboot.
      this.dropLink();
    }
    if (this.rebootTimer !== undefined) clearTimeout(this.rebootTimer);
    this.rebootTimer = setTimeout(() => this.reboot(), dropBle ? 0 : FIRMWARE_REBOOT_DELAY_MS);
    if (dropBle && this.rebootMs === undefined) {
      clearTimeout(this.rebootTimer);
      this.rebootTimer = undefined;
      void Promise.resolve().then(() => this.reboot());
    }
  }

  private violation(what: string): void {
    this.violations.push(what);
  }

  /** Firmware's checks and fix-ups on a set_config, as AdminModule::handleSetConfig does them. */
  private validatedConfig(
    v: Config.Config['payloadVariant'],
  ): Config.Config['payloadVariant']['value'] | undefined {
    if (v.case === 'lora') {
      const l = create(Config.Config_LoRaConfigSchema, v.value);
      if (l.region === Config.Config_LoRaConfig_RegionCode.UNSET)
        this.violation('lora.region UNSET');
      if (!l.txEnabled) this.violation('lora.txEnabled false');
      if (l.hopLimit < 1 || l.hopLimit > FIRMWARE_MAX_HOP_LIMIT) this.violation('lora.hopLimit');
      if (l.codingRate < 4 || l.codingRate > 8) l.codingRate = 5;
      if (l.spreadFactor < 7 || l.spreadFactor > 12) l.spreadFactor = 11;
      if (l.bandwidth === 0) l.bandwidth = 250;
      return l;
    }
    if (v.case === 'device') {
      const d = create(Config.Config_DeviceConfigSchema, v.value);
      if (d.nodeInfoBroadcastSecs < FIRMWARE_NODE_INFO_BROADCAST_SECS.min) {
        d.nodeInfoBroadcastSecs = FIRMWARE_NODE_INFO_BROADCAST_SECS.min;
      }
      return d;
    }
    return v.value;
  }

  // ---- Transport ----
  // Each answers as an async method would (a throw rejects), its work done at once.

  connect(): Promise<void> {
    return promised(() => this.connectNow());
  }

  private connectNow(): void {
    if (this.connected) return;
    this.emitStatus('connecting');
    this.connected = true;
    this.configured = false;
    this.emitStatus('connected');
  }

  disconnect(): Promise<void> {
    return promised(() => this.disconnectNow());
  }

  private disconnectNow(): void {
    if (!this.connected) return;
    this.connected = false;
    this.configured = false;
    this.outbox = [];
    this.emitStatus('disconnected');
  }

  write(bytes: Uint8Array): Promise<void> {
    return promised(() => this.writeNow(bytes));
  }

  private writeNow(bytes: Uint8Array): void {
    if (!this.connected) throw new Error('FakeRadio: not connected');
    const msg = decodeToRadio(bytes);
    this.writes.push(msg);
    const v = msg.payloadVariant;
    switch (v.case) {
      case 'wantConfigId':
        this.lastPhoneTextAt = undefined; // the firmware's limit is per connection
        this.sendConfigDump(v.value);
        break;
      case 'packet':
        this.handlePhonePacket(v.value);
        break;
      default:
        break; // heartbeat, disconnect: nothing to answer.
    }
  }

  onFromRadio(cb: (bytes: Uint8Array) => void): Unsubscribe {
    this.fromRadioListeners.add(cb);
    return () => this.fromRadioListeners.delete(cb);
  }

  onStatus(cb: (status: LinkStatus) => void): Unsubscribe {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  // ---- Test controls ----

  /** The BLE link drops (radio out of range, phone Bluetooth off...). */
  dropLink(): void {
    if (!this.connected) return;
    this.connected = false;
    this.configured = false;
    this.outbox = [];
    this.emitStatus('disconnected');
  }

  /** The transport reconnects by itself (like a BLE auto-reconnect). */
  restoreLink(): void {
    if (this.connected) return;
    this.emitStatus('connecting');
    this.connected = true;
    this.emitStatus('connected');
  }

  /** Sends any FromRadio frame to the phone. */
  injectFromRadio(init: FromRadioInit): void {
    this.deliverRaw(encodeFromRadio(init));
  }

  /** Sends raw bytes to the phone (e.g. garbage or a frame from newer firmware). */
  injectRaw(bytes: Uint8Array): void {
    this.deliverRaw(bytes);
  }

  /** Delivers a packet to the phone as if heard over the air. */
  injectPacket(packet: MeshPacketInit): void {
    this.deliverPacket(encodeFromRadio({ payloadVariant: { case: 'packet', value: packet } }));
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
      id: this.nextPacketId++,
      to: this.nodeNum,
      requestId,
    });
  }

  /** Delivers a decoded packet on any port. `requestId` goes into Data. */
  injectData(
    from: number,
    portnum: Portnums.PortNum | number,
    payload: Uint8Array,
    packet: InjectedPacketFields & { requestId?: number } = {},
  ): void {
    const { requestId, ...rest } = packet;
    this.injectPacket({
      from,
      to: BROADCAST_ADDR,
      id: this.nextPacketId++,
      ...rest,
      payloadVariant: {
        case: 'decoded',
        value: { portnum: portnum as Portnums.PortNum, payload, requestId: requestId ?? 0 },
      },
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
    this.user = create(Mesh.UserSchema, { ...this.user, publicKey });
  }

  /** Lets queued phone sends leave the TX queue (when drainTxQueue is false). */
  drainQueue(): void {
    this.txInFlight = 0;
    this.deliverRaw(
      encodeFromRadio({
        payloadVariant: {
          case: 'queueStatus',
          value: { res: 0, free: this.queueSize, maxlen: this.queueSize, meshPacketId: 0 },
        },
      }),
    );
  }

  /** Index of our channel matching the given name + key, or -1. */
  channelIndexFor(name: string, psk: Uint8Array): number {
    const wantHash = channelHash({ name, psk });
    const wantKey = expandPsk(psk);
    for (const ch of this.channels) {
      if (!ch?.settings || ch.role === Channel.Channel_Role.DISABLED) continue;
      if (channelHash(ch.settings) !== wantHash) continue;
      if ((ch.settings.name || DEFAULT_CHANNEL_NAME) !== (name || DEFAULT_CHANNEL_NAME)) continue;
      if (bytesEqual(expandPsk(ch.settings.psk), wantKey)) return ch.index;
    }
    return -1;
  }

  /** Called by FakeAir when a packet reaches this radio: whether it could decrypt it, and its reply. */
  receiveFromAir(p: AirPacket, hopLimit: number): RxResult {
    const forUs = p.to === this.nodeNum;
    // Our answer to a want_ack packet for us; firmware sends errors on the primary channel.
    const answer = (error: Mesh.Routing_Error, channel = this.primaryChannel()): RxResult => ({
      heard: error === Mesh.Routing_Error.NONE,
      ...(forUs && p.wantAck && channel ? { reply: { error, channel } } : {}),
    });
    if (p.pki) {
      if (!forUs) return { heard: false }; // Only the destination can read it.
      if (!this.pki) return answer(Mesh.Routing_Error.NO_CHANNEL);
      const senderKey = this.knownNodes.get(p.from)?.publicKey;
      if (!hasKey(senderKey)) return answer(Mesh.Routing_Error.PKI_UNKNOWN_PUBKEY);
      if (
        !bytesEqual(senderKey, p.pki.senderKey) ||
        !bytesEqual(p.pki.recipientKey, this.user.publicKey)
      ) {
        return answer(Mesh.Routing_Error.NO_CHANNEL); // An old key: it decrypts to nothing.
      }
      // Decrypted with the sender's key: channel 0, whatever channel either radio is on.
      this.deliverFromAir(p, hopLimit, 0, { pkiEncrypted: true, publicKey: senderKey });
      return answer(Mesh.Routing_Error.NONE);
    }
    const idx = this.channelIndexFor(p.channel.name, p.channel.psk);
    if (idx < 0) return answer(Mesh.Routing_Error.NO_CHANNEL);
    if (p.to !== BROADCAST_ADDR && !forUs) return { heard: true }; // Heard, not for us.
    if (forUs && this.pki && Number(p.data.portnum) === PORT.text) {
      // Firmware 2.5+: "Rejecting legacy DM" (a direct text not encrypted to our key).
      return answer(Mesh.Routing_Error.NO_CHANNEL);
    }
    this.learnNodeInfo(p);
    this.deliverFromAir(p, hopLimit, idx);
    this.answerNodeInfoRequest(p, idx);
    this.answerPositionRequest(p, idx);
    const ch = this.channels[idx]!.settings!;
    return answer(Mesh.Routing_Error.NONE, { name: ch.name, psk: ch.psk });
  }

  private primaryChannel(): AirReply['channel'] | undefined {
    const s = this.channels[0]?.settings;
    return s && { name: s.name, psk: s.psk };
  }

  private deliverFromAir(
    p: AirPacket,
    hopLimit: number,
    channel: number,
    pki: { pkiEncrypted: true; publicKey: Uint8Array } | Record<string, never> = {},
  ): void {
    this.deliverPacket(
      encodeFromRadio({
        payloadVariant: {
          case: 'packet',
          value: {
            from: p.from,
            to: p.to,
            id: p.id,
            channel,
            hopStart: p.hopStart,
            hopLimit,
            wantAck: p.wantAck,
            rxTime: this.validTime ? 1_764_100_000 : 0,
            rxSnr: 6.5,
            ...pki,
            payloadVariant: { case: 'decoded', value: p.data },
          },
        },
      }),
    );
  }

  /** Like firmware's NodeDB::updateUser: keep the node's info, but never replace a known key. */
  private learnNodeInfo(p: AirPacket): void {
    if (p.data.portnum !== Portnums.PortNum.NODEINFO_APP || p.from === this.nodeNum) return;
    let user: Mesh.User;
    try {
      user = fromBinary(Mesh.UserSchema, p.data.payload);
    } catch {
      return;
    }
    const known = this.knownNodes.get(p.from)?.publicKey;
    if (hasKey(known)) user.publicKey = known;
    this.knownNodes.set(p.from, user);
  }

  /** Our node info straight to one node (firmware's NodeInfoModule::sendOurNodeInfo). */
  private sendOurNodeInfo(to: number, channel: AirReply['channel'], requestId = 0): void {
    this.air?.transmit(this, {
      from: this.nodeNum,
      to,
      id: this.nextPacketId++,
      hopStart: DEFAULT_HOP_LIMIT,
      wantAck: false,
      channel,
      data: create(Mesh.DataSchema, {
        portnum: Portnums.PortNum.NODEINFO_APP,
        payload: toBinary(Mesh.UserSchema, this.user),
        requestId,
      }),
    });
  }

  /** Like firmware's NodeInfo module: a node-info request with want_response gets our node info back. */
  private answerNodeInfoRequest(p: AirPacket, channelIndex: number): void {
    if (p.data.portnum !== Portnums.PortNum.NODEINFO_APP || !p.data.wantResponse || !this.air)
      return;
    const key = `${p.from}:${p.id}`;
    if (this.answeredRequests.has(key)) return; // relay copies of the same request
    this.answeredRequests.add(key);
    const ch = this.channels[channelIndex]!.settings!;
    this.sendOurNodeInfo(p.from, { name: ch.name, psk: ch.psk }, p.id);
  }

  /**
   * Like firmware's PositionModule::allocReply: a position request with want_response gets our
   * position back on the channel it came on, but only when that channel's position_precision is
   * non-zero ("Skip location send because precision is set to 0!"): a radio sharing zone only
   * never answers with its position.
   */
  private answerPositionRequest(p: AirPacket, channelIndex: number): void {
    if (Number(p.data.portnum) !== PORT.position || !p.data.wantResponse) return;
    const key = `${p.from}:${p.id}:position`;
    if (this.answeredRequests.has(key)) return; // relay copies of the same request
    this.answeredRequests.add(key);
    const precision = this.channels[channelIndex]?.settings?.moduleSettings?.positionPrecision ?? 0;
    const at = this.ownPosition();
    if (precision === 0 || !at) return;
    const payload = toBinary(
      Mesh.PositionSchema,
      create(Mesh.PositionSchema, { ...at, precisionBits: precision }),
    );
    this.transmitOwn(channelIndex, Portnums.PortNum.POSITION_APP, payload, p.from, p.id);
  }

  /** Our position as firmware shares it: GPS, else the phone's last. */
  private ownPosition(): Mesh.Position | undefined {
    return this.gps
      ? create(Mesh.PositionSchema, {
          latitudeI: Math.round(this.gps.lat * 1e7),
          longitudeI: Math.round(this.gps.lon * 1e7),
          locationSource: Mesh.Position_LocSource.LOC_INTERNAL,
        })
      : this.localPosition;
  }

  // ---- Internals ----

  private emitStatus(s: LinkStatus): void {
    for (const cb of [...this.statusListeners]) cb(s);
  }

  private deliverRaw(bytes: Uint8Array): void {
    if (!this.connected) return;
    this.outbox.push(bytes);
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    void Promise.resolve().then(() => {
      this.flushScheduled = false;
      const frames = this.outbox;
      this.outbox = [];
      for (const f of frames) {
        if (!this.connected) return;
        for (const cb of [...this.fromRadioListeners]) cb(f);
      }
    });
  }

  /** Packets for the phone wait until it has finished the config handshake. */
  private deliverPacket(bytes: Uint8Array): void {
    if (this.connected && this.configured) this.deliverRaw(bytes);
    else this.pendingForPhone.push(bytes);
  }

  private sendConfigDump(nonce: number): void {
    this.handshakes++;
    this.configured = false;
    const send = (v: FromRadioInit['payloadVariant']) =>
      this.deliverRaw(encodeFromRadio({ payloadVariant: v }));
    send({
      case: 'myInfo',
      value: { myNodeNum: this.nodeNum, rebootCount: 1, minAppVersion: 30200 },
    });
    send({
      case: 'nodeInfo',
      value: {
        num: this.nodeNum,
        user: this.user,
        lastHeard: 1_764_100_000,
        ...(this.deviceMetrics ? { deviceMetrics: this.deviceMetrics } : {}),
      },
    });
    send({
      case: 'metadata',
      value: { firmwareVersion: this.firmwareVersion, hasBluetooth: true, hasPKC: true },
    });
    for (const ch of this.channels) if (ch) send({ case: 'channel', value: ch });
    for (const [name, value] of Object.entries(this.config)) {
      send({
        case: 'config',
        value: { payloadVariant: { case: name, value } as Config.Config['payloadVariant'] },
      });
    }
    send({
      case: 'moduleConfig',
      value: { payloadVariant: { case: 'mqtt', value: { enabled: false } } },
    });
    for (const [num, user] of this.knownNodes) {
      send({ case: 'nodeInfo', value: { num, user, lastHeard: 1_764_099_000, snr: 5 } });
    }
    send({ case: 'configCompleteId', value: nonce });
    this.configured = true;
    const pending = this.pendingForPhone.splice(0);
    for (const b of pending) this.deliverRaw(b);
  }

  private handlePhonePacket(p: Mesh.MeshPacket): void {
    const id = p.id || this.nextPacketId++;
    if (this.rateLimitsText(p)) {
      // Stock firmware: QueueStatus res 0, then RATE_LIMIT_EXCEEDED, packet dropped.
      this.rateLimited.push(id);
      this.deliverQueueStatus(0, id);
      this.sendRouting(id, Mesh.Routing_Error.RATE_LIMIT_EXCEEDED, this.nodeNum);
      return;
    }
    const encodeError = this.encodeError(p);
    if (encodeError !== undefined) {
      // Router::send: the packet is dropped with a NAK to the phone, and the error is the
      // QueueStatus result too (the phone reads QueueStatus first).
      this.deliverQueueStatus(encodeError, id);
      this.sendRouting(id, encodeError, this.nodeNum);
      return;
    }
    const queueFull = this.txInFlight >= this.queueSize;
    const res = queueFull ? QUEUE_FULL_RES : this.queueStatusRes;
    if (res === 0) this.txInFlight++;
    this.deliverQueueStatus(res, id);
    if (res !== 0) return;
    if (this.drainTxQueue) this.txInFlight--;

    if (p.payloadVariant.case !== 'decoded') return;
    const data = p.payloadVariant.value;

    // Local admin: the phone configuring its own radio.
    if (data.portnum === Portnums.PortNum.ADMIN_APP && (p.to === this.nodeNum || p.to === 0)) {
      const admin = decodeAdmin(data.payload);
      if (this.refuseAdmin?.(admin)) {
        this.sendRouting(id, Mesh.Routing_Error.NO_RESPONSE, this.nodeNum);
        return;
      }
      this.applyAdmin(admin);
      if (data.wantResponse || p.wantAck)
        this.sendRouting(id, Mesh.Routing_Error.NONE, this.nodeNum);
      return;
    }

    if (Number(data.portnum) === PORT.position && !this.position.fixedPosition) {
      // PositionModule: "Incoming update from MYSELF" becomes our position.
      try {
        this.localPosition = fromBinary(Mesh.PositionSchema, data.payload);
      } catch {
        // Not a position: firmware ignores it too.
      }
      if (p.to === this.nodeNum) return;
    }

    const ch = this.channels[p.channel]!.settings!;
    const peerKey = this.usesPki(p) ? this.knownNodes.get(p.to)?.publicKey : undefined;

    let sent: AirResult = { heard: [], replies: new Map() };
    if (this.air) {
      sent = this.air.transmit(this, {
        from: this.nodeNum,
        to: p.to,
        id,
        hopStart: p.hopLimit || DEFAULT_HOP_LIMIT,
        wantAck: p.wantAck,
        channel: { name: ch.name, psk: ch.psk },
        data,
        ...(hasKey(peerKey)
          ? { pki: { senderKey: this.user.publicKey, recipientKey: peerKey } }
          : {}),
      });
    }
    const heardBy = sent.heard;

    if (!p.wantAck || this.ackMode === 'none') return;
    if (this.ackMode === 'nak') {
      this.sendRouting(id, Mesh.Routing_Error.MAX_RETRANSMIT, this.nodeNum);
      return;
    }
    if (p.to === BROADCAST_ADDR) {
      // Implicit ack: we heard a neighbour rebroadcast it (or there is no air to check).
      if (!this.air || heardBy.length > 0)
        this.sendRouting(id, Mesh.Routing_Error.NONE, this.nodeNum);
      else this.sendRouting(id, Mesh.Routing_Error.MAX_RETRANSMIT, this.nodeNum);
    } else if (!this.air) {
      this.sendRouting(id, Mesh.Routing_Error.NONE, p.to);
    } else {
      // The destination's ack or error, if we can read the channel it came back on; else our
      // radio retries and gives up.
      const reply = sent.replies.get(p.to);
      if (!reply || this.channelIndexFor(reply.channel.name, reply.channel.psk) < 0) {
        this.sendRouting(id, Mesh.Routing_Error.MAX_RETRANSMIT, this.nodeNum);
        return;
      }
      this.sendRouting(id, reply.error, p.to);
      if (reply.error === Mesh.Routing_Error.PKI_UNKNOWN_PUBKEY && this.pki) {
        // ReliableRouter: "PKI decrypt failure, send a NodeInfo", so a retry can work.
        this.sendOurNodeInfo(p.to, reply.channel);
      }
    }
  }

  /** Firmware public-key encrypts this phone packet (a direct message on a port that allows it). */
  private usesPki(p: Mesh.MeshPacket): boolean {
    return (
      this.pki &&
      p.to !== BROADCAST_ADDR &&
      p.to !== this.nodeNum &&
      p.payloadVariant.case === 'decoded' &&
      !PKI_EXEMPT_PORTS.includes(Number(p.payloadVariant.value.portnum))
    );
  }

  /** Why Router::perhapsEncode would refuse this phone packet, if it would. */
  private encodeError(p: Mesh.MeshPacket): Mesh.Routing_Error | undefined {
    if (p.payloadVariant.case !== 'decoded') return undefined;
    const data = p.payloadVariant.value;
    if (data.portnum === Portnums.PortNum.ADMIN_APP && (p.to === this.nodeNum || p.to === 0)) {
      return undefined; // Local admin never goes on the air.
    }
    const ch = this.channels[p.channel];
    if (!ch?.settings || ch.role === Channel.Channel_Role.DISABLED) {
      return Mesh.Routing_Error.NO_CHANNEL;
    }
    if (this.usesPki(p) && !hasKey(this.knownNodes.get(p.to)?.publicKey)) {
      // "Unknown public key for destination node, refusing to send legacy DM".
      return Mesh.Routing_Error.PKI_SEND_FAIL_PUBLIC_KEY;
    }
    return undefined;
  }

  /** A text from the phone inside the firmware's rate-limit window (accepted ones restart it). */
  private rateLimitsText(p: Mesh.MeshPacket): boolean {
    if (p.payloadVariant.case !== 'decoded') return false;
    if (p.payloadVariant.value.portnum !== Portnums.PortNum.TEXT_MESSAGE_APP) return false;
    const now = Date.now();
    const last = this.lastPhoneTextAt;
    if (this.textRateLimitMs > 0 && last !== undefined && now - last < this.textRateLimitMs) {
      return true;
    }
    this.lastPhoneTextAt = now;
    return false;
  }

  private deliverQueueStatus(res: number, meshPacketId: number): void {
    if (!this.sendQueueStatus) return;
    this.deliverRaw(
      encodeFromRadio({
        payloadVariant: {
          case: 'queueStatus',
          value: {
            res,
            free: Math.max(0, this.queueSize - this.txInFlight),
            maxlen: this.queueSize,
            meshPacketId,
          },
        },
      }),
    );
  }

  private sendRouting(requestId: number, error: Mesh.Routing_Error, from: number): void {
    this.deliverRaw(
      encodeFromRadio({
        payloadVariant: {
          case: 'packet',
          value: {
            from,
            to: this.nodeNum,
            id: this.nextPacketId++,
            channel: 0,
            payloadVariant: {
              case: 'decoded',
              value: {
                portnum: Portnums.PortNum.ROUTING_APP,
                payload: encodeRouting(error),
                requestId,
              },
            },
          },
        },
      }),
    );
  }

  private applyAdmin(a: Admin.AdminMessage): void {
    this.adminLog.push(a);
    const v = a.payloadVariant;
    switch (v.case) {
      case 'beginEditSettings':
        this.editing = true;
        break;
      case 'commitEditSettings':
        this.editing = false;
        if (!this.channels.some((c) => c?.role === Channel.Channel_Role.PRIMARY)) {
          this.violation('no PRIMARY channel');
        }
        this.save();
        this.scheduleReboot(true);
        break;
      case 'setChannel': {
        const c = v.value;
        if (c.index < 0 || c.index >= MAX_CHANNELS) {
          this.violation('channel index out of range');
          break;
        }
        if (c.role !== Channel.Channel_Role.DISABLED) {
          const psk = c.settings?.psk ?? new Uint8Array();
          if (!VALID_PSK_LENGTHS.includes(psk.length)) this.violation('channel key length');
          if (encodeUtf8(c.settings?.name ?? '').length > MAX_CHANNEL_NAME_BYTES) {
            this.violation('channel name too long');
          }
        }
        if (c.role === Channel.Channel_Role.PRIMARY) {
          // Channels::setChannel: a new primary demotes any other.
          for (const other of this.channels) {
            if (other?.role === Channel.Channel_Role.PRIMARY)
              other.role = Channel.Channel_Role.SECONDARY;
          }
        }
        this.channels[c.index] = c;
        if (!this.editing) this.save(); // saveChanges(SEGMENT_CHANNELS, false): no reboot
        break;
      }
      case 'setOwner': {
        const o = v.value;
        if ((o.longName && !o.longName.trim()) || (o.shortName && !o.shortName.trim())) {
          this.violation('blank owner name');
          break;
        }
        let changed = false;
        if (o.longName && o.longName !== this.user.longName) changed = true;
        if (o.shortName && o.shortName !== this.user.shortName) changed = true;
        if (o.isLicensed !== this.user.isLicensed) changed = true;
        this.user = create(Mesh.UserSchema, {
          ...this.user,
          ...(o.longName ? { longName: o.longName } : {}),
          ...(o.shortName ? { shortName: o.shortName } : {}),
          isLicensed: o.isLicensed,
        });
        if (changed && !this.editing) {
          this.save();
          this.scheduleReboot(false);
        }
        break;
      }
      case 'setConfig': {
        const kind = v.value.payloadVariant.case;
        if (!kind) break;
        const value = this.validatedConfig(v.value.payloadVariant);
        if (value) this.config[kind] = value;
        if (!this.editing) {
          this.save();
          this.scheduleReboot(true);
        }
        break;
      }
      default:
        break;
    }
  }

  // ---- The radio's own UI and modules ----

  /** A text typed on the radio itself (its screen or canned messages), broadcast on `channel`. */
  sendFromDevice(text: string, channel = 0): AirResult {
    return this.transmitOwn(channel, Portnums.PortNum.TEXT_MESSAGE_APP, encodeUtf8(text));
  }

  /**
   * Firmware's PositionModule tick: our position (GPS, else the phone's last) goes out on the
   * first channel with a non-zero position_precision. Returns whether it sent one.
   */
  broadcastOwnPosition(): boolean {
    const at = this.ownPosition();
    if (!at) return false;
    const index = this.channels.findIndex(
      (c) =>
        c?.settings &&
        c.role !== Channel.Channel_Role.DISABLED &&
        (c.settings.moduleSettings?.positionPrecision ?? 0) !== 0,
    );
    if (index < 0) return false; // "Skip location send because precision is set to 0!"
    const p = create(Mesh.PositionSchema, {
      ...at,
      time: this.validTime ? Math.floor(Date.now() / 1000) : 0,
      precisionBits: this.channels[index]!.settings!.moduleSettings!.positionPrecision,
    });
    const payload = toBinary(Mesh.PositionSchema, p);
    const sent = this.transmitOwn(index, Portnums.PortNum.POSITION_APP, payload).sent;
    // sendToMesh(p, RX_SRC_LOCAL, ccToPhone = true): the phone sees its radio's own position.
    if (sent)
      this.injectData(this.nodeNum, Portnums.PortNum.POSITION_APP, payload, { channel: index });
    return sent;
  }

  private transmitOwn(
    channel: number,
    portnum: Portnums.PortNum,
    payload: Uint8Array,
    to: number = BROADCAST_ADDR,
    requestId = 0,
  ): AirResult & { sent: boolean } {
    const ch = this.channels[channel];
    if (
      !this.air ||
      !this.canTransmit ||
      !ch?.settings ||
      ch.role === Channel.Channel_Role.DISABLED
    ) {
      return { heard: [], replies: new Map(), sent: false };
    }
    const r = this.air.transmit(this, {
      from: this.nodeNum,
      to,
      id: this.nextPacketId++,
      hopStart: this.lora.hopLimit || DEFAULT_HOP_LIMIT,
      wantAck: false,
      channel: { name: ch.settings.name, psk: ch.settings.psk },
      data: create(Mesh.DataSchema, { portnum, payload, requestId }),
    });
    return { ...r, sent: true };
  }
}

export interface FakeAirOptions {
  /** Extra copies of every packet each receiver gets, as if relays rebroadcast it. Default 0. */
  duplicates?: number;
  /**
   * Radios start out knowing each other's node info (default true). False: they learn it only
   * from NodeInfo packets on the air, as real radios do.
   */
  introduce?: boolean;
}

/** In-memory shared radio channel for several FakeRadios. */
export class FakeAir {
  readonly radios = new Set<FakeRadio>();
  /** Every transmission, in order (for assertions and replays). */
  readonly log: AirPacket[] = [];
  duplicates: number;
  readonly introduce: boolean;

  constructor(opts: FakeAirOptions = {}) {
    this.duplicates = opts.duplicates ?? 0;
    this.introduce = opts.introduce ?? true;
  }

  /** Puts a radio on the air; radios learn each other's node info. */
  attach(...radios: FakeRadio[]): this {
    for (const r of radios) {
      r.air = this;
      for (const other of this.introduce ? this.radios : []) {
        other.knownNodes.set(r.nodeNum, r.user);
        r.knownNodes.set(other.nodeNum, other.user);
      }
      this.radios.add(r);
    }
    return this;
  }

  /** Returns the radios that could decrypt it, and the replies of those it was addressed to. */
  transmit(sender: FakeRadio, p: AirPacket): AirResult {
    this.log.push(p);
    return this.deliver(sender, p, 1 + this.duplicates);
  }

  /**
   * Re-delivers a logged transmission, as if a relay rebroadcast it again
   * (same from + packet id, one hop fewer). Default: the last one.
   */
  rebroadcast(index = this.log.length - 1, copies = 1): number[] {
    const p = this.log[index];
    if (!p) throw new Error('FakeAir: nothing to rebroadcast');
    const sender = [...this.radios].find((r) => r.nodeNum === p.from);
    return this.deliver(sender, p, copies, 1).heard;
  }

  private deliver(
    sender: FakeRadio | undefined,
    p: AirPacket,
    copies: number,
    firstHop = 0,
  ): AirResult {
    const result: AirResult = { heard: [], replies: new Map() };
    // Stock firmware sends nothing without a region, tx_enabled and a primary channel.
    if (sender && !sender.canTransmit) return result;
    for (const r of this.radios) {
      if (r === sender) continue;
      // Another region, modem or frequency slot: the packet never reaches this radio.
      if (sender && r.airSlot !== sender.airSlot) continue;
      let ok = false;
      for (let c = 0; c < copies; c++) {
        const rx = r.receiveFromAir(p, Math.max(0, p.hopStart - firstHop - c));
        ok = rx.heard || ok;
        if (rx.reply && !result.replies.has(r.nodeNum)) result.replies.set(r.nodeNum, rx.reply);
      }
      if (ok) result.heard.push(r.nodeNum);
    }
    return result;
  }
}

export type { AirPacket, AirReply };
