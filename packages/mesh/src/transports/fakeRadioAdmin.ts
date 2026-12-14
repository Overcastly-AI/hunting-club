/**
 * FakeRadio's local AdminMessages (FakeTransport.ts): edit transactions, channels, owner and
 * config, with the checks and reboots stock firmware applies.
 */

import { encodeUtf8 } from '../runtime';
import { create } from '@bufbuild/protobuf';
import { Admin, Channel, Mesh } from '../protobufs';
import { MAX_CHANNELS, MAX_CHANNEL_NAME_BYTES, VALID_PSK_LENGTHS } from '../codec/channelUrl';
import { FakeRadioLink } from './fakeRadioLink';

export abstract class FakeRadioAdmin extends FakeRadioLink {
  protected applyAdmin(a: Admin.AdminMessage): void {
    this.adminLog.push(a);
    const v = a.payloadVariant;
    switch (v.case) {
      case 'beginEditSettings':
        this.editing = true;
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

  private commitEdit(): void {
    this.editing = false;
    if (!this.channels.some((c) => c?.role === Channel.Channel_Role.PRIMARY)) {
      this.violation('no PRIMARY channel');
    }
    this.save();
    this.scheduleReboot(true);
  }

  private setChannel(c: AdminValue<'setChannel'>): void {
    if (c.index < 0 || c.index >= MAX_CHANNELS) {
      this.violation('channel index out of range');
      return;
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
  }

  private setOwner(o: AdminValue<'setOwner'>): void {
    if ((o.longName && !o.longName.trim()) || (o.shortName && !o.shortName.trim())) {
      this.violation('blank owner name');
      return;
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
  }

  private setConfig(c: AdminValue<'setConfig'>): void {
    const kind = c.payloadVariant.case;
    if (!kind) return;
    const value = this.validatedConfig(c.payloadVariant);
    if (value) this.config[kind] = value;
    if (!this.editing) {
      this.save();
      this.scheduleReboot(true);
    }
  }
}

type AdminValue<K extends Admin.AdminMessage['payloadVariant']['case']> = Extract<
  Admin.AdminMessage['payloadVariant'],
  { case: K }
>['value'];
