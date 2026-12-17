/**
 * FakeRadio's and FakeAir's options, constants and shapes (FakeTransport.ts). Test doubles only.
 */
import { create, type MessageInitShape } from '@bufbuild/protobuf';
import { Admin, Channel, Config, Mesh, Portnums, Telemetry } from '../protobufs';
import { PUBLIC_KEY_BYTES } from '../codec/radio';
import type { ChannelSettings } from '../codec/channelUrl';
import { FIRMWARE_NODE_INFO_BROADCAST_SECS, FIRMWARE_TEXT_RATE_LIMIT_MS } from '../firmware';
import type { LatLon } from '../codec/appPort';
import { FIRMWARE_ERRNO } from '../delivery';

export type FromRadioInit = MessageInitShape<typeof Mesh.FromRadioSchema>;
export type MeshPacketInit = MessageInitShape<typeof Mesh.MeshPacketSchema>;
export type DeviceMetricsInit = MessageInitShape<typeof Telemetry.DeviceMetricsSchema>;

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

/**
 * What a test sets to script the radio (FakeRadio's own fields, from FakeRadioOptions); its parts
 * read them each time they need one.
 */
export interface RadioControls {
  readonly firmwareVersion: string;
  readonly ackMode: AckMode;
  readonly sendQueueStatus: boolean;
  readonly queueStatusRes: number;
  readonly drainTxQueue: boolean;
  readonly textRateLimitMs: number;
  readonly deviceMetrics: DeviceMetricsInit | undefined;
  readonly refuseAdmin: ((admin: Admin.AdminMessage) => boolean) | undefined;
  readonly gps: LatLon | undefined;
  readonly validTime: boolean;
}

/** A radio's controls from its options, with their defaults. */
export function radioControls(opts: FakeRadioOptions): RadioControls {
  return {
    firmwareVersion: opts.firmwareVersion ?? '2.7.26.54e0d8d',
    ackMode: opts.ackMode ?? 'auto',
    sendQueueStatus: opts.sendQueueStatus ?? true,
    queueStatusRes: opts.queueStatusRes ?? 0,
    drainTxQueue: opts.drainTxQueue ?? true,
    textRateLimitMs: opts.textRateLimitMs ?? FIRMWARE_TEXT_RATE_LIMIT_MS,
    deviceMetrics: opts.deviceMetrics,
    refuseAdmin: undefined,
    gps: opts.gps,
    validTime: opts.validTime ?? true,
  };
}

/** Firmware's NodeDB::installDefaultConfig node-info interval (3 h). */
export const DEFAULT_DEVICE: MessageInitShape<typeof Config.Config_DeviceConfigSchema> = {
  role: Config.Config_DeviceConfig_Role.CLIENT,
  nodeInfoBroadcastSecs: FIRMWARE_NODE_INFO_BROADCAST_SECS.default,
};

/** What a radio keeps in flash (restored on reboot). */
export interface SavedState {
  channels: (Channel.Channel | undefined)[];
  config: Record<string, Config.Config['payloadVariant']['value']>;
  longName: string;
  shortName: string;
}

/** A radio's reply to a packet addressed to it, and the channel it goes out on. */
export interface AirReply {
  error: Mesh.Routing_Error;
  channel: { name: string; psk: Uint8Array };
}

/** What one radio made of a packet it heard. */
export interface RxResult {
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

export interface AirPacket {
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
export const PKI_EXEMPT_PORTS: readonly number[] = [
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

export const hasKey = (key: Uint8Array | undefined): key is Uint8Array =>
  key?.length === PUBLIC_KEY_BYTES;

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
