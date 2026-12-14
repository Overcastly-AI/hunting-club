/**
 * The hunt radio profile, field by field (provisioning.ts): the channels, LoRa, position and
 * device settings wanted on a radio, read-modify-write over what it holds, and how each is
 * compared to decide whether to write.
 */
import {
  clone,
  create,
  type DescMessage,
  type MessageInitShape,
  type MessageShape,
} from '@bufbuild/protobuf';
import { Channel, Config } from './protobufs';
import {
  BAD_KEY_LENGTH,
  HUNT_POSITION_PRECISION,
  MAX_CHANNELS,
  MAX_CHANNEL_NAME_BYTES,
  VALID_PSK_LENGTHS,
} from './codec/channelUrl';
import { DEFAULT_HOP_LIMIT, usableHopLimit } from './codec/radio';
import { FIRMWARE_NODE_INFO_BROADCAST_SECS } from './firmware';
import { bytesEqual, encodeUtf8 } from './runtime';
import {
  GpsMode,
  HUNT_CHANNEL_INDEX,
  HUNT_DEVICE_PROFILE,
  HUNT_NODE_INFO_BROADCAST_SECS,
  RECOMMENDED_POSITION_CONFIG,
  RadioProfileError,
  Region,
  type PositionInit,
  type ProvisioningPlan,
} from './huntProfile';

/**
 * LoRa fields the club (or party) decides, from its channel set: every radio in it must match or
 * they cannot hear each other. Custom modem fields count only without a preset. The region is
 * not one: it stays the radio's own (see desiredLora).
 */
const LORA_GROUP_FIELDS = ['usePreset', 'modemPreset', 'channelNum', 'overrideFrequency'] as const;
const LORA_CUSTOM_MODEM_FIELDS = ['bandwidth', 'spreadFactor', 'codingRate'] as const;

/** Firmware's own LoRa defaults (NodeDB::installDefaultConfig) for a radio whose config is unknown. */
const FIRMWARE_LORA_DEFAULTS: MessageInitShape<typeof Config.Config_LoRaConfigSchema> = {
  usePreset: true,
  modemPreset: Config.Config_LoRaConfig_ModemPreset.LONG_FAST,
  hopLimit: DEFAULT_HOP_LIMIT,
  txEnabled: true,
  sx126xRxBoostedGain: true,
};

export function validatePlan(plan: ProvisioningPlan): void {
  const { channels } = plan;
  if (channels.length === 0 || channels.length > MAX_CHANNELS) {
    throw new RangeError(`Need 1 to ${MAX_CHANNELS} channels`);
  }
  const hunt = plan.huntChannelIndex ?? HUNT_CHANNEL_INDEX;
  if (hunt < 0 || hunt >= channels.length) throw new RangeError('huntChannelIndex is out of range');
  for (const s of channels) {
    // Firmware pads a short key with zeros (Channels::getKey): the radio would not match others.
    if (!VALID_PSK_LENGTHS.includes(s.psk.length)) {
      throw new RadioProfileError('bad-plan', BAD_KEY_LENGTH);
    }
    if (encodeUtf8(s.name).length > MAX_CHANNEL_NAME_BYTES) {
      throw new RadioProfileError('bad-plan', 'Channel name is too long');
    }
  }
}

/** All 8 channels: 0 = PRIMARY, then SECONDARY, the rest DISABLED. */
export function desiredChannels(plan: ProvisioningPlan): Channel.Channel[] {
  const hunt = plan.huntChannelIndex ?? HUNT_CHANNEL_INDEX;
  return Array.from({ length: MAX_CHANNELS }, (_, index) => {
    const s = plan.channels[index];
    if (!s) return create(Channel.ChannelSchema, { index, role: Channel.Channel_Role.DISABLED });
    // Never on a channel anyone can read (no key, or a 1-byte public default key).
    const precision = plan.sharingLocation && s.psk.length > 1 ? HUNT_POSITION_PRECISION : 0;
    const settings = clone(Channel.ChannelSettingsSchema, s);
    settings.moduleSettings = create(Channel.ModuleSettingsSchema, {
      isMuted: s.moduleSettings?.isMuted ?? false,
      positionPrecision: index === hunt ? precision : 0,
    });
    return create(Channel.ChannelSchema, {
      index,
      role: index === 0 ? Channel.Channel_Role.PRIMARY : Channel.Channel_Role.SECONDARY,
      settings,
    });
  });
}

/** How a radio's channel differs from the wanted one. */
export function channelDiff(
  have: Channel.Channel | undefined,
  want: Channel.Channel,
): 'same' | 'precision' | 'other' {
  if (!have || have.role !== want.role) return 'other';
  if (want.role === Channel.Channel_Role.DISABLED) return 'same';
  const h = have.settings;
  const w = want.settings!;
  if (!h || h.name !== w.name || !bytesEqual(h.psk, w.psk)) return 'other';
  if ((h.moduleSettings?.isMuted ?? false) !== w.moduleSettings!.isMuted) return 'other';
  return (h.moduleSettings?.positionPrecision ?? 0) === w.moduleSettings!.positionPrecision
    ? 'same'
    : 'precision';
}

/** The radio's LoRa section with the group's fields, a sane hop limit and transmit on. */
export function desiredLora(
  current: Config.Config_LoRaConfig | undefined,
  group: Config.Config_LoRaConfig | undefined,
): Config.Config_LoRaConfig {
  // The radio's section; one we never read (no config dump yet) starts from firmware defaults
  // in the group's region.
  const out = current
    ? clone(Config.Config_LoRaConfigSchema, current)
    : create(Config.Config_LoRaConfigSchema, {
        ...FIRMWARE_LORA_DEFAULTS,
        region: group?.region ?? Region.UNSET,
      });
  if (group) {
    const fields = group.usePreset
      ? LORA_GROUP_FIELDS
      : [...LORA_GROUP_FIELDS, ...LORA_CUSTOM_MODEM_FIELDS];
    for (const f of fields) {
      (out as Record<string, unknown>)[f] = group[f];
    }
  }
  out.hopLimit = usableHopLimit(group?.hopLimit || out.hopLimit);
  out.txEnabled = true;
  // The region is where the radio is used, a legal setting: always the radio's own. Firmware
  // never transmits without one, and guessing could be illegal, so the hunter must set it.
  if (out.region === Region.UNSET) {
    throw new RadioProfileError('region-unset', 'The radio has no region set');
  }
  return out;
}

/** The LoRa fields compared to decide whether to write (firmware rewrites custom modem fields under a preset). */
export function loraOwnedFields(lora: Config.Config_LoRaConfig): string[] {
  return [
    ...LORA_GROUP_FIELDS,
    ...(lora.usePreset ? [] : LORA_CUSTOM_MODEM_FIELDS),
    'hopLimit',
    'txEnabled',
  ];
}

export function desiredPositionPatch(
  current: Config.Config_PositionConfig | undefined,
  overrides: Partial<PositionInit> | undefined,
): Record<string, unknown> {
  const patch: Record<string, unknown> = { ...RECOMMENDED_POSITION_CONFIG, ...overrides };
  // A radio with no GPS reports NOT_PRESENT (firmware sets it when it finds none): keep that,
  // or every connect would write ENABLED again. The phone's position stands in for it.
  if (current?.gpsMode === GpsMode.NOT_PRESENT && overrides?.gpsMode === undefined) {
    patch.gpsMode = GpsMode.NOT_PRESENT;
  }
  return patch;
}

export function desiredDevicePatch(
  current: Config.Config_DeviceConfig | undefined,
): Record<string, unknown> {
  const secs = current?.nodeInfoBroadcastSecs ?? 0;
  const { min, default: max } = FIRMWARE_NODE_INFO_BROADCAST_SECS;
  return {
    ...HUNT_DEVICE_PROFILE,
    nodeInfoBroadcastSecs: secs >= min && secs <= max ? secs : HUNT_NODE_INFO_BROADCAST_SECS,
  };
}

/** Starts from a copy of `base` (or defaults) and overlays the patch's own fields. */
export function merged<D extends DescMessage>(
  schema: D,
  base: MessageShape<D> | undefined,
  patch: Record<string, unknown>,
): MessageShape<D> {
  const out = base ? clone(schema, base) : create(schema);
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

export function sameFields(a: object, b: object, fields: readonly string[]): boolean {
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return fields.every((f) => x[f] === y[f]);
}
