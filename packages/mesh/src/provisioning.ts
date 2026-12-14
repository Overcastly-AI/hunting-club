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
import { create, type MessageInitShape } from '@bufbuild/protobuf';
import { Admin, Config } from './protobufs';
import type { ChannelSet } from './codec/channelUrl';
import { ownerChange } from './owner';
import {
  RadioProfileError,
  type AdminMessage,
  type CurrentRadioConfig,
  type ProvisioningPlan,
} from './huntProfile';
import {
  channelDiff,
  desiredChannels,
  desiredDevicePatch,
  desiredLora,
  desiredPositionPatch,
  loraOwnedFields,
  merged,
  sameFields,
  validatePlan,
} from './provisioningFields';

export {
  HUNT_CHANNEL_INDEX,
  HUNT_DEVICE_PROFILE,
  HUNT_NODE_INFO_BROADCAST_SECS,
  RECOMMENDED_POSITION_CONFIG,
  RadioProfileError,
  type AdminMessage,
  type CurrentRadioConfig,
  type ProvisioningPlan,
  type RadioProfileErrorCode,
} from './huntProfile';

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
