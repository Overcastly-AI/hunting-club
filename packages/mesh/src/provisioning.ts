/**
 * The hunt radio profile: the one definition of what Hunt Club puts on a member's radio (club,
 * club party, free party or Solo), and the AdminMessages that bring a radio to it. Documented in
 * docs/research/meshtastic.md ("Hunt radio profile").
 *
 * Read-modify-write: stock firmware replaces a whole sub-config on each set_config (and a whole
 * channel on each set_channel), so every write starts from the radio's current section and
 * changes only the fields this profile owns. Fields it does not own (GPS pins, TX power, the
 * board's frequency offset, RX boosted gain, MQTT, display...) keep the radio's values.
 *
 * Idempotent: only what differs from the radio is written; a radio that already matches gets no
 * message at all, so checking on every connect costs nothing.
 *
 * One reboot: everything but a hunt-channel position precision change goes inside
 *   begin_edit_settings ... commit_edit_settings
 * (firmware saves once at commit and reboots once). A precision change on its own is a lone
 * set_channel: firmware saves it without a reboot (AdminModule::handleSetChannel), which is how
 * check-in and check-out switch location sharing.
 *
 * Location sharing: firmware sends its position on the first channel with a non-zero
 * position_precision, and none when every channel has 0 (PositionModule::sendOurPosition). The
 * hunt channel carries HUNT_POSITION_PRECISION while checked in and 0 otherwise (spec: location
 * is shared only while checked in); every other channel has 0.
 *
 * Never log a plan or its messages: they carry channel keys.
 */
import {
  clone,
  create,
  type DescMessage,
  type MessageInitShape,
  type MessageShape,
} from '@bufbuild/protobuf';
import { Admin, Channel, Config } from './protobufs';
import type { ChannelSet, ChannelSettings } from './codec/channelUrl';
import {
  HUNT_POSITION_PRECISION,
  MAX_CHANNELS,
  MAX_CHANNEL_NAME_BYTES,
  VALID_PSK_LENGTHS,
} from './codec/channelUrl';
import { DEFAULT_HOP_LIMIT } from './codec/radio';
import { FIRMWARE_MAX_HOP_LIMIT, FIRMWARE_NODE_INFO_BROADCAST_SECS } from './firmware';
import { encodeUtf8 } from './runtime';
import { ownerChange } from './owner';

export type AdminMessage = Admin.AdminMessage;

const { Config_DeviceConfig_Role: Role, Config_DeviceConfig_RebroadcastMode: Rebroadcast } = Config;
const GpsMode = Config.Config_PositionConfig_GpsMode;
const Region = Config.Config_LoRaConfig_RegionCode;

type DeviceInit = MessageInitShape<typeof Config.Config_DeviceConfigSchema>;
type PositionInit = MessageInitShape<typeof Config.Config_PositionConfigSchema>;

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

export function planFromChannelSet(cs: ChannelSet, current?: CurrentRadioConfig): ProvisioningPlan {
  if (!cs.loraConfig) throw new RadioProfileError('bad-plan', 'Channel set has no radio settings');
  const plan: ProvisioningPlan = { channels: cs.settings, lora: cs.loraConfig };
  if (current) plan.current = current;
  return plan;
}

/**
 * The AdminMessages that bring the radio (`plan.current`) to the profile, in the order they must
 * be sent; empty when it already matches.
 */
export function buildProvisioningMessages(plan: ProvisioningPlan): AdminMessage[] {
  validatePlan(plan);
  const cur = plan.current ?? {};
  const admin = (v: MessageInitShape<typeof Admin.AdminMessageSchema>['payloadVariant']) =>
    create(Admin.AdminMessageSchema, { payloadVariant: v });

  const channelWrites: AdminMessage[] = [];
  let precisionOnly = true;
  desiredChannels(plan).forEach((want, index) => {
    const diff = channelDiff(cur.channels?.get(index), want);
    if (diff === 'same') return;
    if (diff !== 'precision') precisionOnly = false;
    channelWrites.push(admin({ case: 'setChannel', value: want }));
  });

  const configWrites: AdminMessage[] = [];
  const lora = desiredLora(cur.lora, plan.lora);
  if (!cur.lora || !sameFields(cur.lora, lora, loraOwnedFields(lora))) {
    configWrites.push(
      admin({ case: 'setConfig', value: { payloadVariant: { case: 'lora', value: lora } } }),
    );
  }
  const positionPatch = desiredPositionPatch(cur.position, plan.position);
  const position = merged(Config.Config_PositionConfigSchema, cur.position, positionPatch);
  if (!cur.position || !sameFields(cur.position, position, Object.keys(positionPatch))) {
    configWrites.push(
      admin({
        case: 'setConfig',
        value: { payloadVariant: { case: 'position', value: position } },
      }),
    );
  }
  const devicePatch = desiredDevicePatch(cur.device);
  const device = merged(Config.Config_DeviceConfigSchema, cur.device, devicePatch);
  if (!cur.device || !sameFields(cur.device, device, Object.keys(devicePatch))) {
    configWrites.push(
      admin({ case: 'setConfig', value: { payloadVariant: { case: 'device', value: device } } }),
    );
  }
  const ownerWrite = plan.owner && ownerChange(cur, plan.owner);
  if (ownerWrite) configWrites.push(ownerWrite);

  if (configWrites.length === 0 && precisionOnly) return channelWrites;
  return inEditTransaction([...channelWrites, ...configWrites]);
}

/** begin_edit_settings, the messages, commit_edit_settings: firmware saves and reboots once. */
export function inEditTransaction(msgs: readonly AdminMessage[]): AdminMessage[] {
  const edit = (c: 'beginEditSettings' | 'commitEditSettings') =>
    create(Admin.AdminMessageSchema, { payloadVariant: { case: c, value: true } });
  return [edit('beginEditSettings'), ...msgs, edit('commitEditSettings')];
}

/**
 * What bringing the radio (`plan.current`) to the plan takes: nothing; a lone set_channel for the
 * hunt channel's position precision, which firmware saves with no reboot (check-in, check-out,
 * an Ask for a Hand); or a settings transaction, which reboots the radio once.
 */
export type ProvisioningWrite = 'none' | 'precision' | 'reboot';

export function provisioningWrite(plan: ProvisioningPlan): ProvisioningWrite {
  const msgs = buildProvisioningMessages(plan);
  if (msgs.length === 0) return 'none';
  return msgs[0]!.payloadVariant.case === 'beginEditSettings' ? 'reboot' : 'precision';
}

/** True when the radio already carries the plan's profile (nothing to write). */
export function radioMatchesPlan(plan: ProvisioningPlan): boolean {
  return provisioningWrite(plan) === 'none';
}

// ---- The profile, field by field ----

function validatePlan(plan: ProvisioningPlan): void {
  const { channels } = plan;
  if (channels.length === 0 || channels.length > MAX_CHANNELS) {
    throw new RangeError(`Need 1 to ${MAX_CHANNELS} channels`);
  }
  const hunt = plan.huntChannelIndex ?? HUNT_CHANNEL_INDEX;
  if (hunt < 0 || hunt >= channels.length) throw new RangeError('huntChannelIndex is out of range');
  for (const s of channels) {
    // Firmware pads a short key with zeros (Channels::getKey): the radio would not match others.
    if (!VALID_PSK_LENGTHS.includes(s.psk.length)) {
      throw new RadioProfileError('bad-plan', 'Channel key has an invalid length');
    }
    if (encodeUtf8(s.name).length > MAX_CHANNEL_NAME_BYTES) {
      throw new RadioProfileError('bad-plan', 'Channel name is too long');
    }
  }
}

/** All 8 channels: 0 = PRIMARY, then SECONDARY, the rest DISABLED. */
function desiredChannels(plan: ProvisioningPlan): Channel.Channel[] {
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
function channelDiff(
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
function desiredLora(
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
  const hop = group?.hopLimit || out.hopLimit;
  out.hopLimit = hop >= 1 && hop <= FIRMWARE_MAX_HOP_LIMIT ? hop : DEFAULT_HOP_LIMIT;
  out.txEnabled = true;
  // The region is where the radio is used, a legal setting: always the radio's own. Firmware
  // never transmits without one, and guessing could be illegal, so the hunter must set it.
  if (out.region === Region.UNSET) {
    throw new RadioProfileError('region-unset', 'The radio has no region set');
  }
  return out;
}

/** The LoRa fields compared to decide whether to write (firmware rewrites custom modem fields under a preset). */
function loraOwnedFields(lora: Config.Config_LoRaConfig): string[] {
  return [
    ...LORA_GROUP_FIELDS,
    ...(lora.usePreset ? [] : LORA_CUSTOM_MODEM_FIELDS),
    'hopLimit',
    'txEnabled',
  ];
}

function desiredPositionPatch(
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

function desiredDevicePatch(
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
function merged<D extends DescMessage>(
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

function sameFields(a: object, b: object, fields: readonly string[]): boolean {
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return fields.every((f) => x[f] === y[f]);
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
