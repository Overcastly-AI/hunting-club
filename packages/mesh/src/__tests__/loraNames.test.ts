import { create } from '@bufbuild/protobuf';
import { LORA_REGION_CODES } from '@huntclub/shared';

import { DEFAULT_CHANNEL_NAME } from '../codec/channelUrl';
import { channelDisplayName, presetName, regionName, roleName } from '../loraNames';
import { Config } from '../protobufs';

const { Config_LoRaConfig_RegionCode: Region, Config_LoRaConfig_ModemPreset: Preset } = Config;
const lora = (init: Parameters<typeof create<typeof Config.Config_LoRaConfigSchema>>[1]) =>
  create(Config.Config_LoRaConfigSchema, init);

describe('LoRa names (Advanced radio settings)', () => {
  it('names the region as Meshtastic apps do, or nothing while it is unset', () => {
    expect(regionName(lora({ region: Region.US }))).toBe('US');
    expect(regionName(lora({ region: Region.EU_868 }))).toBe('EU 868');
    expect(regionName(lora({ region: Region.UNSET }))).toBeNull();
    expect(regionName(undefined)).toBeNull();
  });

  it('names the preset the way firmware names an unnamed channel', () => {
    const longFast = lora({ usePreset: true, modemPreset: Preset.LONG_FAST });
    expect(presetName(longFast)).toBe(DEFAULT_CHANNEL_NAME);
    expect(presetName(lora({ usePreset: true, modemPreset: Preset.MEDIUM_SLOW }))).toBe(
      'MediumSlow',
    );
    expect(presetName(lora({ usePreset: false, bandwidth: 250 }))).toBe('Custom');
    expect(presetName(undefined)).toBeNull();
  });

  it('names the device role as Meshtastic apps do', () => {
    const device = (role: Config.Config_DeviceConfig_Role) =>
      create(Config.Config_DeviceConfigSchema, { role });
    expect(roleName(device(Config.Config_DeviceConfig_Role.CLIENT))).toBe('Client');
    expect(roleName(device(Config.Config_DeviceConfig_Role.CLIENT_MUTE))).toBe('Client Mute');
    expect(roleName(device(Config.Config_DeviceConfig_Role.ROUTER_LATE))).toBe('Router Late');
    expect(roleName(undefined)).toBeNull();
  });

  it('calls an unnamed channel by its preset, and a named one by its name', () => {
    const longFast = lora({ usePreset: true, modemPreset: Preset.LONG_FAST });
    expect(channelDisplayName('', longFast)).toBe('LongFast');
    expect(channelDisplayName('Party', longFast)).toBe('Party');
    expect(channelDisplayName('', undefined)).toBe('');
  });
});

describe('the regions a club can pick (shared LORA_REGIONS)', () => {
  it('are every one a stock firmware region code, so a club region goes onto radios unchanged', () => {
    for (const code of LORA_REGION_CODES) {
      const value = Region[code as keyof typeof Region];
      expect([code, typeof value]).toEqual([code, 'number']);
      expect(value).not.toBe(Region.UNSET);
    }
  });
});
