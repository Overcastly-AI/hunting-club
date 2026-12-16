/**
 * FakeRadio's state (FakeTransport.ts): its settings, what it saved to flash, reboots, and
 * firmware's checks on a set_config. The layers above add the phone link (fakeRadioLink.ts), the
 * phone's packets (fakeRadioPhone.ts), the air (fakeRadioAir.ts) and the test controls.
 */
import { create } from '@bufbuild/protobuf';
import { Admin, Channel, Config, Mesh } from '../protobufs';
import { RADIO_TX_QUEUE_SIZE, nodeId } from '../codec/radio';
import { MAX_CHANNELS, defaultLoRaConfig, type ChannelSettings } from '../codec/channelUrl';
import { frequencySlot } from '../frequencySlot';
import type { LinkStatus, Transport, Unsubscribe } from '../transport';
import {
  FIRMWARE_MAX_HOP_LIMIT,
  FIRMWARE_NODE_INFO_BROADCAST_SECS,
  FIRMWARE_REBOOT_DELAY_MS,
  FIRMWARE_TEXT_RATE_LIMIT_MS,
} from '../firmware';
import { RECOMMENDED_POSITION_CONFIG } from '../provisioning';
import type { LatLon } from '../codec/appPort';
import {
  DEFAULT_DEVICE,
  fakePublicKey,
  TEST_PSK,
  type DeviceMetricsInit,
  type AckMode,
  type FakeRadioOptions,
  type SavedState,
} from './fakeRadioTypes';
import type { FakeAir } from './fakeAir';

export abstract class FakeRadioState implements Transport {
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
  protected readonly rebootMs: number | undefined;
  protected readonly gpsPresent: boolean;
  protected saved!: SavedState;
  protected rebootTimer: ReturnType<typeof setTimeout> | undefined;

  protected connected = false;
  protected configured = false;
  protected txInFlight = 0;
  protected readonly statusListeners = new Set<(s: LinkStatus) => void>();
  protected readonly fromRadioListeners = new Set<(b: Uint8Array) => void>();
  /** Packets received while the phone was away; replayed after the next config dump. */
  protected readonly pendingForPhone: Uint8Array[] = [];
  protected outbox: Uint8Array[] = [];
  protected flushScheduled = false;
  /** Packet ids this radio makes up (its own packets, and replies it reports for others). */
  protected nextPacketId: number;
  /** When the last text from the phone was accepted, on this connection. */
  protected lastPhoneTextAt: number | undefined;
  protected readonly answeredRequests = new Set<string>();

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

    this.channels.push(...initialChannels(opts.channels));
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

  /** The BLE link drops (FakeRadioLink). */
  abstract dropLink(): void;
  /** The link comes back (FakeRadioLink). */
  abstract restoreLink(): void;
  abstract connect(): Promise<void>;
  abstract disconnect(): Promise<void>;
  abstract write(bytes: Uint8Array): Promise<void>;
  abstract onFromRadio(cb: (bytes: Uint8Array) => void): Unsubscribe;
  abstract onStatus(cb: (status: LinkStatus) => void): Unsubscribe;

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

  /**
   * What decides whether two radios can hear each other: region, modem and frequency slot. The
   * slot is firmware's own (frequencySlot): a pinned channel_num and the slot a primary channel's
   * name picks are the same frequency when they are the same number.
   */
  get airSlot(): string {
    const l = this.lora;
    const primary = this.channels.find((c) => c?.role === Channel.Channel_Role.PRIMARY);
    const modem = l.usePreset
      ? `p${l.modemPreset}`
      : `c${l.bandwidth}/${l.spreadFactor}/${l.codingRate}`;
    const name = primary?.settings?.name ?? '';
    const slot = l.overrideFrequency
      ? `f${l.overrideFrequency}`
      : `s${frequencySlot(l, name) ?? `${l.channelNum}/${name}`}`;
    return `${l.region}/${modem}/${slot}`;
  }

  protected save(): void {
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
  protected scheduleReboot(dropBle: boolean): void {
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

  protected violation(what: string): void {
    this.violations.push(what);
  }

  /** Firmware's checks and fix-ups on a set_config, as AdminModule::handleSetConfig does them. */
  protected validatedConfig(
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
}

/** The radio's channel slots from `chans` (default one private Test channel): PRIMARY first. */
function initialChannels(chans: ChannelSettings[] | undefined): Channel.Channel[] {
  const settings = chans ?? [
    create(Channel.ChannelSettingsSchema, { name: 'Test', psk: TEST_PSK }),
  ];
  return Array.from({ length: MAX_CHANNELS }, (_, i) => {
    const s = settings[i];
    return create(Channel.ChannelSchema, {
      index: i,
      role: s
        ? i === 0
          ? Channel.Channel_Role.PRIMARY
          : Channel.Channel_Role.SECONDARY
        : Channel.Channel_Role.DISABLED,
      ...(s ? { settings: s } : {}),
    });
  });
}
