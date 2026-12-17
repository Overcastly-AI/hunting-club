/**
 * FakeRadio's state (FakeTransport.ts): its settings, what it saved to flash, the nodes it knows
 * and the records tests read. Its other parts (fakeRadioParts.ts) read and change it; FakeRadio
 * hands tests the same values. What tests set to script it is FakeRadio's own (RadioControls).
 */
import { create } from '@bufbuild/protobuf';
import { Admin, Channel, Config, Mesh } from '../protobufs';
import { RADIO_TX_QUEUE_SIZE, nodeId } from '../codec/radio';
import {
  DEFAULT_CHANNEL_NAME,
  MAX_CHANNELS,
  channelHash,
  defaultLoRaConfig,
  expandPsk,
  type ChannelSettings,
} from '../codec/channelUrl';
import { bytesEqual } from '../runtime';
import { frequencySlot } from '../frequencySlot';
import { RECOMMENDED_POSITION_CONFIG } from '../provisioning';
import {
  DEFAULT_DEVICE,
  fakePublicKey,
  TEST_PSK,
  type FakeRadioOptions,
  type SavedState,
} from './fakeRadioTypes';
import type { FakeAir } from './fakeAir';

export class RadioState {
  readonly nodeNum: number;
  /** Our node info; other radios on the air hold this object until they hear a new one. */
  user: Mesh.User;
  /** Firmware 2.5+ public-key direct messages (FakeRadioOptions.pki). */
  readonly pki: boolean;
  readonly channels: (Channel.Channel | undefined)[] = [];
  readonly config: Record<string, Config.Config['payloadVariant']['value']> = {};
  readonly queueSize: number;
  /** The phone's packets in the TX queue now. */
  txInFlight = 0;
  /** Texts from the phone this radio dropped for coming too soon (as firmware logs "Rate limit portnum 1"). */
  readonly rateLimited: number[] = [];
  /** Every ToRadio the phone wrote, decoded, in order. */
  readonly writes: Mesh.ToRadio[] = [];
  /** AdminMessages applied to this radio, in order. */
  readonly adminLog: Admin.AdminMessage[] = [];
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
  /** The position firmware shares: GPS, else the phone's last (PositionModule). */
  localPosition: Mesh.Position | undefined;
  readonly modelReboots: boolean;
  readonly rebootMs: number | undefined;
  private readonly gpsPresent: boolean;
  private saved!: SavedState;
  /** Packet ids this radio makes up (its own packets, and replies it reports for others). */
  private nextPacketId: number;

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
    this.queueSize = opts.queueSize ?? RADIO_TX_QUEUE_SIZE;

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
    this.modelReboots = opts.reboots ?? true;
    this.rebootMs = opts.rebootMs;
    this.save();
  }

  /** A new packet id of this radio's own. */
  nextId(): number {
    return this.nextPacketId++;
  }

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

  /** Saves channels, config and owner to flash. */
  save(): void {
    this.saved = {
      channels: this.channels.map((c) => c && create(Channel.ChannelSchema, c)),
      config: Object.fromEntries(Object.entries(this.config).map(([k, v]) => [k, v])),
      longName: this.user.longName,
      shortName: this.user.shortName,
    };
  }

  /** What a reboot keeps: what was saved to flash. The open transaction is lost. */
  restoreSaved(): void {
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
  }

  violation(what: string): void {
    this.violations.push(what);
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
