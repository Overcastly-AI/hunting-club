import { create } from '@bufbuild/protobuf';

import { DEFAULT_CHANNEL_NAME } from '../codec/channelUrl';
import { channelDisplayName, presetName, regionName } from '../loraNames';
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

  it('calls an unnamed channel by its preset, and a named one by its name', () => {
    const longFast = lora({ usePreset: true, modemPreset: Preset.LONG_FAST });
    expect(channelDisplayName('', longFast)).toBe('LongFast');
    expect(channelDisplayName('Party', longFast)).toBe('Party');
    expect(channelDisplayName('', undefined)).toBe('');
  });
});
