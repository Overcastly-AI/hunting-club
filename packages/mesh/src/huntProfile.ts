/**
 * The hunt radio profile's settings and plan (provisioning.ts): the device, channel and position
 * settings every hunt radio carries, what our radio holds now, and the plan that brings it to the
 * profile. Never log a plan: it carries channel keys.
 */
import type { MessageInitShape } from '@bufbuild/protobuf';
import { Admin, Channel, Config } from './protobufs';
import type { ChannelSettings } from './codec/channelUrl';
import { FIRMWARE_NODE_INFO_BROADCAST_SECS } from './firmware';

export type AdminMessage = Admin.AdminMessage;

export const { Config_DeviceConfig_Role: Role, Config_DeviceConfig_RebroadcastMode: Rebroadcast } =
  Config;
export const GpsMode = Config.Config_PositionConfig_GpsMode;
export const Region = Config.Config_LoRaConfig_RegionCode;

export type DeviceInit = MessageInitShape<typeof Config.Config_DeviceConfigSchema>;
export type PositionInit = MessageInitShape<typeof Config.Config_PositionConfigSchema>;

/**
 * Device settings every hunt radio carries: a plain CLIENT that relays everything it can read,
 * so radios find each other (NodeInfo) and pass on each other's messages. TRACKER, SENSOR,
 * CLIENT_HIDDEN and CLIENT_MUTE stop a radio from being messaged, relaying or announcing itself.
 */
export const HUNT_DEVICE_PROFILE = {
  role: Role.CLIENT,
  rebroadcastMode: Rebroadcast.ALL,
} as const satisfies DeviceInit;

/** The channel that carries positions while checked in: the club's, or a free party's, primary. */
export const HUNT_CHANNEL_INDEX = 0;

/** The NodeInfo interval written when the radio's is outside the firmware's own range. */
export const HUNT_NODE_INFO_BROADCAST_SECS = FIRMWARE_NODE_INFO_BROADCAST_SECS.default;

/** Spec: one setting for now (120 s + smart position) until real-radio testing. */
export const RECOMMENDED_POSITION_CONFIG: Readonly<PositionInit> = {
  gpsMode: GpsMode.ENABLED,
  gpsUpdateInterval: 30,
  positionBroadcastSecs: 120,
  positionBroadcastSmartEnabled: true,
  broadcastSmartMinimumDistance: 30,
  broadcastSmartMinimumIntervalSecs: 60,
  // A fixed position makes firmware ignore the phone's position (PositionModule).
  fixedPosition: false,
  positionFlags:
    Config.Config_PositionConfig_PositionFlags.ALTITUDE |
    Config.Config_PositionConfig_PositionFlags.TIMESTAMP,
};

export interface CurrentRadioConfig {
  device?: Config.Config_DeviceConfig;
  position?: Config.Config_PositionConfig;
  lora?: Config.Config_LoRaConfig;
  /** The radio's channels by index (MeshClient.channels). Unknown ones are written. */
  channels?: ReadonlyMap<number, Channel.Channel>;
  /** The radio's owner (our node's User). */
  owner?: { longName: string; shortName: string; isLicensed?: boolean };
}

export interface ProvisioningPlan {
  /** Channels in order: first is PRIMARY, the rest SECONDARY. Usually from a ChannelSet. */
  channels: ChannelSettings[];
  /**
   * The group's radio settings (from its ChannelSet): preset, slot, hop limit. Absent: keep the
   * radio's (a Solo radio with no group). Its region is not used: the radio keeps its own.
   */
  lora?: Config.Config_LoRaConfig;
  /** Index of the channel that carries positions while checked in; all others get 0. Default HUNT_CHANNEL_INDEX. */
  huntChannelIndex?: number;
  /** Checked in: the hunt channel shares positions. Default false (spec: only while checked in). */
  sharingLocation?: boolean;
  /** Overrides on top of RECOMMENDED_POSITION_CONFIG. */
  position?: Partial<PositionInit>;
  /** The hunter's name and initials as the radio's owner, when known. */
  owner?: { longName: string; shortName: string };
  /** The radio's current config, merged under our settings so unrelated fields survive. */
  current?: CurrentRadioConfig;
}

export type RadioProfileErrorCode =
  /** Neither the group nor the radio names a LoRa region: the hunter must pick one. */
  | 'region-unset'
  /** Something firmware would refuse or silently change (bad key length, long name...). */
  | 'bad-plan';

export class RadioProfileError extends Error {
  constructor(
    readonly code: RadioProfileErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'RadioProfileError';
  }
}
