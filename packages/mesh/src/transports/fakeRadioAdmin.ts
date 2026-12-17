/**
 * FakeRadio's local AdminMessages and reboots (FakeTransport.ts), as stock AdminModule does them
 * (src/modules/AdminModule.cpp, Channels.cpp):
 * - set_config replaces a whole sub-config and set_channel a whole channel; firmware fixes up
 *   what it must (LoRa custom modem fields, a NodeInfo interval under the minimum) and demotes
 *   any other PRIMARY when a new one is set.
 * - Inside begin_edit_settings, changes live in RAM until commit_edit_settings saves them; the
 *   commit drops BLE and reboots. A reboot loses anything unsaved. Outside a transaction each
 *   change saves at once; a changed owner or a config that needs it reboots
 *   FIRMWARE_REBOOT_DELAY_MS later (BLE stays up meanwhile), and set_channel never reboots.
 * - Anything firmware would refuse or silently change is recorded in `violations`.
 */
import { encodeUtf8 } from '../runtime';
import { create } from '@bufbuild/protobuf';
import { Admin, Channel, Config, Mesh } from '../protobufs';
import { MAX_CHANNELS, MAX_CHANNEL_NAME_BYTES, VALID_PSK_LENGTHS } from '../codec/channelUrl';
import {
  FIRMWARE_MAX_HOP_LIMIT,
  FIRMWARE_NODE_INFO_BROADCAST_SECS,
  FIRMWARE_REBOOT_DELAY_MS,
} from '../firmware';
import type { RadioState } from './fakeRadioState';
import type { PhoneLink } from './fakeRadioLink';

export interface RadioAdminDeps {
  readonly state: RadioState;
  /** The phone's link, which a reboot drops and brings back (fakeRadioLink.ts). */
  readonly link: Pick<PhoneLink, 'drop' | 'restore'>;
}

export class RadioAdmin {
  private readonly deps: RadioAdminDeps;
  private rebootTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(deps: RadioAdminDeps) {
    this.deps = deps;
  }

  apply(a: Admin.AdminMessage): void {
    this.deps.state.adminLog.push(a);
    const v = a.payloadVariant;
    switch (v.case) {
      case 'beginEditSettings':
        this.deps.state.editing = true;
        break;
      case 'commitEditSettings':
        this.commitEdit();
        break;
      case 'setChannel':
        this.setChannel(v.value);
        break;
      case 'setOwner':
        this.setOwner(v.value);
        break;
      case 'setConfig':
        this.setConfig(v.value);
        break;
      default:
        break;
    }
  }

  /**
   * Reboots: anything not saved is lost, the open transaction too, and the phone's link drops
   * and comes back (instantly, or after `rebootMs`).
   */
  reboot(): void {
    const { state, link } = this.deps;
    if (this.rebootTimer !== undefined) clearTimeout(this.rebootTimer);
    this.rebootTimer = undefined;
    state.reboots++;
    state.restoreSaved();
    link.drop();
    const back = () => link.restore();
    if (state.rebootMs === undefined) void Promise.resolve().then(back);
    else setTimeout(back, state.rebootMs);
  }

  /** Firmware's AdminModule::reboot(DEFAULT_REBOOT_SECONDS): BLE stays up until then. */
  private scheduleReboot(dropBle: boolean): void {
    if (!this.deps.state.modelReboots) return;
    if (dropBle) {
      // disableBluetooth(), then the reboot.
      this.deps.link.drop();
    }
    if (this.rebootTimer !== undefined) clearTimeout(this.rebootTimer);
    this.rebootTimer = setTimeout(() => this.reboot(), dropBle ? 0 : FIRMWARE_REBOOT_DELAY_MS);
    if (dropBle && this.deps.state.rebootMs === undefined) {
      clearTimeout(this.rebootTimer);
      this.rebootTimer = undefined;
      void Promise.resolve().then(() => this.reboot());
    }
  }

  private commitEdit(): void {
    const state = this.deps.state;
    state.editing = false;
    if (!state.channels.some((c) => c?.role === Channel.Channel_Role.PRIMARY)) {
      state.violation('no PRIMARY channel');
    }
    state.save();
    this.scheduleReboot(true);
  }

  private setChannel(c: AdminValue<'setChannel'>): void {
    const state = this.deps.state;
    if (c.index < 0 || c.index >= MAX_CHANNELS) {
      state.violation('channel index out of range');
      return;
    }
    if (c.role !== Channel.Channel_Role.DISABLED) {
      const psk = c.settings?.psk ?? new Uint8Array();
      if (!VALID_PSK_LENGTHS.includes(psk.length)) state.violation('channel key length');
      if (encodeUtf8(c.settings?.name ?? '').length > MAX_CHANNEL_NAME_BYTES) {
        state.violation('channel name too long');
      }
    }
    if (c.role === Channel.Channel_Role.PRIMARY) {
      // Channels::setChannel: a new primary demotes any other.
      for (const other of state.channels) {
        if (other?.role === Channel.Channel_Role.PRIMARY)
          other.role = Channel.Channel_Role.SECONDARY;
      }
    }
    state.channels[c.index] = c;
    if (!state.editing) state.save(); // saveChanges(SEGMENT_CHANNELS, false): no reboot
  }

  private setOwner(o: AdminValue<'setOwner'>): void {
    const state = this.deps.state;
    if ((o.longName && !o.longName.trim()) || (o.shortName && !o.shortName.trim())) {
      state.violation('blank owner name');
      return;
    }
    let changed = false;
    if (o.longName && o.longName !== state.user.longName) changed = true;
    if (o.shortName && o.shortName !== state.user.shortName) changed = true;
    if (o.isLicensed !== state.user.isLicensed) changed = true;
    state.user = create(Mesh.UserSchema, {
      ...state.user,
      ...(o.longName ? { longName: o.longName } : {}),
      ...(o.shortName ? { shortName: o.shortName } : {}),
      isLicensed: o.isLicensed,
    });
    if (changed && !state.editing) {
      state.save();
      this.scheduleReboot(false);
    }
  }

  private setConfig(c: AdminValue<'setConfig'>): void {
    const state = this.deps.state;
    const kind = c.payloadVariant.case;
    if (!kind) return;
    const value = validatedConfig(c.payloadVariant, (what) => state.violation(what));
    if (value) state.config[kind] = value;
    if (!state.editing) {
      state.save();
      this.scheduleReboot(true);
    }
  }
}

type AdminValue<K extends Admin.AdminMessage['payloadVariant']['case']> = Extract<
  Admin.AdminMessage['payloadVariant'],
  { case: K }
>['value'];

/** Firmware's checks and fix-ups on a set_config, as AdminModule::handleSetConfig does them. */
function validatedConfig(
  v: Config.Config['payloadVariant'],
  violation: (what: string) => void,
): Config.Config['payloadVariant']['value'] | undefined {
  if (v.case === 'lora') {
    const l = create(Config.Config_LoRaConfigSchema, v.value);
    if (l.region === Config.Config_LoRaConfig_RegionCode.UNSET) violation('lora.region UNSET');
    if (!l.txEnabled) violation('lora.txEnabled false');
    if (l.hopLimit < 1 || l.hopLimit > FIRMWARE_MAX_HOP_LIMIT) violation('lora.hopLimit');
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
