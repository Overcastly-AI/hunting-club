// FakeRadio's local AdminMessages through its public API, from a bare phone end: edit
// transactions, channels, owner and config, firmware's checks, and the reboots they cause.

import { create, type MessageInitShape } from '@bufbuild/protobuf';
import { Channel, Config } from '../protobufs';
import { FIRMWARE_NODE_INFO_BROADCAST_SECS, FIRMWARE_REBOOT_DELAY_MS } from '../firmware';
import { TEST_PSK } from '../transports/FakeTransport';
import { tick } from '../testing/fixtures';
import { radioWithPhone, type PhoneEnd } from '../testing/fakeRadioFixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

const begin = (phone: PhoneEnd) =>
  phone.admin({ payloadVariant: { case: 'beginEditSettings', value: true } });
const commit = (phone: PhoneEnd) =>
  phone.admin({ payloadVariant: { case: 'commitEditSettings', value: true } });

const channel = (index: number, role: Channel.Channel_Role, name = 'Hunt', psk = TEST_PSK) =>
  create(Channel.ChannelSchema, { index, role, settings: { name, psk } });

const setChannel = (phone: PhoneEnd, c: Channel.Channel) =>
  phone.admin({ payloadVariant: { case: 'setChannel', value: c } });

const setOwner = (phone: PhoneEnd, longName: string, shortName = '') =>
  phone.admin({ payloadVariant: { case: 'setOwner', value: { longName, shortName } } });

const setLora = (phone: PhoneEnd, lora: MessageInitShape<typeof Config.Config_LoRaConfigSchema>) =>
  phone.admin({
    payloadVariant: {
      case: 'setConfig',
      value: { payloadVariant: { case: 'lora', value: lora } },
    },
  });

describe('FakeRadio: edit transactions', () => {
  it('keeps changes in RAM until the commit, which saves them, drops BLE and reboots', async () => {
    const { radio, phone } = await radioWithPhone();
    await begin(phone);
    expect(radio.editing).toBe(true);
    await setChannel(phone, channel(1, Channel.Channel_Role.SECONDARY));
    await setOwner(phone, 'Alice');
    expect(radio.reboots).toBe(0);
    await commit(phone);
    expect(radio.editing).toBe(false);
    expect(radio.reboots).toBe(1);
    expect(phone.statuses.slice(-3)).toEqual(['disconnected', 'connecting', 'connected']);
    expect(radio.channels[1]!.settings!.name).toBe('Hunt');
    expect(radio.user.longName).toBe('Alice');
    expect(radio.violations).toEqual([]);
  });

  it('loses what was not saved on a reboot', async () => {
    const { radio, phone } = await radioWithPhone({ longName: 'Before' });
    await begin(phone);
    await setChannel(phone, channel(2, Channel.Channel_Role.SECONDARY));
    await setOwner(phone, 'After');
    radio.reboot();
    await tick();
    expect(radio.editing).toBe(false);
    expect(radio.channels[2]!.role).toBe(Channel.Channel_Role.DISABLED);
    expect(radio.user.longName).toBe('Before');
  });

  it('flags a commit that leaves no PRIMARY channel', async () => {
    const { radio, phone } = await radioWithPhone();
    await begin(phone);
    await setChannel(phone, channel(0, Channel.Channel_Role.DISABLED));
    await commit(phone);
    expect(radio.violations).toEqual(['no PRIMARY channel']);
  });
});

describe('FakeRadio: channels', () => {
  it('saves a channel at once outside a transaction, and never reboots for it', async () => {
    const { radio, phone } = await radioWithPhone();
    await setChannel(phone, channel(1, Channel.Channel_Role.SECONDARY));
    await tick(FIRMWARE_REBOOT_DELAY_MS);
    radio.reboot();
    await tick();
    expect(radio.reboots).toBe(1);
    expect(radio.channels[1]!.settings!.name).toBe('Hunt');
  });

  it('demotes the old PRIMARY when a new one is set', async () => {
    const { radio, phone } = await radioWithPhone();
    await setChannel(phone, channel(1, Channel.Channel_Role.PRIMARY));
    expect(radio.channels.map((c) => c!.role).slice(0, 2)).toEqual([
      Channel.Channel_Role.SECONDARY,
      Channel.Channel_Role.PRIMARY,
    ]);
  });

  it('flags a channel firmware would refuse or change', async () => {
    const { radio, phone } = await radioWithPhone();
    await setChannel(phone, channel(8, Channel.Channel_Role.SECONDARY));
    await setChannel(phone, channel(1, Channel.Channel_Role.SECONDARY, 'x', Uint8Array.of(1, 2)));
    await setChannel(phone, channel(2, Channel.Channel_Role.SECONDARY, 'a'.repeat(12)));
    expect(radio.violations).toEqual([
      'channel index out of range',
      'channel key length',
      'channel name too long',
    ]);
    expect(radio.channels).toHaveLength(8);
  });
});

describe('FakeRadio: owner', () => {
  it('reboots a while after a changed owner, BLE up meanwhile', async () => {
    const { radio, phone } = await radioWithPhone();
    await setOwner(phone, 'Alice', 'AL');
    expect(phone.statuses.at(-1)).toBe('connected');
    await tick(FIRMWARE_REBOOT_DELAY_MS - 1);
    expect(radio.reboots).toBe(0);
    await tick(1);
    expect(radio.reboots).toBe(1);
    expect(radio.user).toMatchObject({ longName: 'Alice', shortName: 'AL' });
  });

  it('does not reboot for an owner that did not change', async () => {
    const { radio, phone } = await radioWithPhone({ longName: 'Alice', shortName: 'AL' });
    await setOwner(phone, 'Alice', 'AL');
    await tick(FIRMWARE_REBOOT_DELAY_MS);
    expect(radio.reboots).toBe(0);
  });

  it('flags a blank owner name and keeps the old one', async () => {
    const { radio, phone } = await radioWithPhone({ longName: 'Alice' });
    await setOwner(phone, '  ');
    expect(radio.violations).toEqual(['blank owner name']);
    expect(radio.user.longName).toBe('Alice');
  });
});

describe('FakeRadio: config', () => {
  it('fixes up a LoRa config as firmware does and flags what it would refuse', async () => {
    const { radio, phone } = await radioWithPhone();
    await setLora(phone, { codingRate: 9, spreadFactor: 13, bandwidth: 0, hopLimit: 8 });
    expect(radio.violations).toEqual([
      'lora.region UNSET',
      'lora.txEnabled false',
      'lora.hopLimit',
    ]);
    expect(radio.lora).toMatchObject({ codingRate: 5, spreadFactor: 11, bandwidth: 250 });
    expect(radio.canTransmit).toBe(false);
  });

  it('raises a NodeInfo interval under the minimum, and saves and reboots at once', async () => {
    const { radio, phone } = await radioWithPhone();
    await phone.admin({
      payloadVariant: {
        case: 'setConfig',
        value: { payloadVariant: { case: 'device', value: { nodeInfoBroadcastSecs: 60 } } },
      },
    });
    expect(radio.reboots).toBe(1);
    expect(radio.device.nodeInfoBroadcastSecs).toBe(FIRMWARE_NODE_INFO_BROADCAST_SECS.min);
  });
});

describe('FakeRadio: config sections', () => {
  it('ignores a set_config with no section', async () => {
    const { radio, phone } = await radioWithPhone();
    const before = { ...radio.config };
    await phone.admin({ payloadVariant: { case: 'setConfig', value: {} } });
    expect(radio.config).toEqual(before);
    expect(radio.reboots).toBe(0);
  });

  it('keeps gps_mode NOT_PRESENT on a radio with no GPS, after a reboot too', async () => {
    const { radio, phone } = await radioWithPhone({ gpsPresent: false });
    expect(radio.position.gpsMode).toBe(Config.Config_PositionConfig_GpsMode.NOT_PRESENT);
    await phone.admin({
      payloadVariant: {
        case: 'setConfig',
        value: {
          payloadVariant: {
            case: 'position',
            value: { gpsMode: Config.Config_PositionConfig_GpsMode.ENABLED },
          },
        },
      },
    });
    expect(radio.reboots).toBe(1);
    expect(radio.position.gpsMode).toBe(Config.Config_PositionConfig_GpsMode.NOT_PRESENT);
  });
});

describe('FakeRadio: reboots', () => {
  it('never reboots when told not to model reboots', async () => {
    const { radio, phone } = await radioWithPhone({ reboots: false });
    await setOwner(phone, 'Alice');
    await setLora(phone, { region: Config.Config_LoRaConfig_RegionCode.US, txEnabled: true });
    await tick(FIRMWARE_REBOOT_DELAY_MS);
    expect(radio.reboots).toBe(0);
    expect(phone.statuses.at(-1)).toBe('connected');
  });

  it('brings the link back rebootMs after a reboot', async () => {
    const { radio, phone } = await radioWithPhone({ rebootMs: 1_000 });
    await commit(phone);
    expect(phone.statuses.at(-1)).toBe('disconnected');
    await tick(999);
    expect(phone.statuses.at(-1)).toBe('disconnected');
    await tick(1);
    expect(phone.statuses.at(-1)).toBe('connected');
    expect(radio.reboots).toBe(1);
  });

  it('replaces a pending delayed reboot with the one a commit causes', async () => {
    const { radio, phone } = await radioWithPhone({ rebootMs: 1_000 });
    await setOwner(phone, 'Alice');
    await commit(phone);
    await tick(FIRMWARE_REBOOT_DELAY_MS + 1_000);
    expect(radio.reboots).toBe(1);
  });

  it('cancels a pending reboot when rebooted by hand', async () => {
    const { radio, phone } = await radioWithPhone();
    await setOwner(phone, 'Alice');
    radio.reboot();
    await tick(FIRMWARE_REBOOT_DELAY_MS);
    expect(radio.reboots).toBe(1);
  });
});
