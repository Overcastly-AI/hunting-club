/**
 * The frequency slot, as stock firmware works it out (frequencySlot.ts), against values firmware
 * itself reports: US LongFast's default channel is slot 20 (906.875 MHz, "channel_num: 20" in a
 * radio's boot log), and EU 868 has a single LongFast slot.
 */
import { channelSetAtSlot, channelSetWithKey, defaultLoRaConfig } from '../codec/channelUrl';
import {
  MAX_FREQUENCY_SLOT,
  firmwareNameHash,
  frequencySlot,
  frequencySlotCount,
  type SlotLoRa,
} from '../frequencySlot';
import { Config } from '../protobufs';

const Region = Config.Config_LoRaConfig_RegionCode;
const Preset = Config.Config_LoRaConfig_ModemPreset;
const US_LONG_FAST = defaultLoRaConfig();
const lora = (change: Partial<SlotLoRa>): SlotLoRa => ({ ...US_LONG_FAST, ...change });

describe('firmwareNameHash', () => {
  it('is djb2 over the name, as firmware hashes a channel name', () => {
    expect(firmwareNameHash('')).toBe(5381);
    expect(firmwareNameHash('LongFast')).toBe(130429955);
  });
});

describe('frequencySlotCount', () => {
  it.each([
    ['US LongFast', lora({}), 104],
    ['US LongSlow', lora({ modemPreset: Preset.LONG_SLOW }), 208],
    ['US ShortTurbo', lora({ modemPreset: Preset.SHORT_TURBO }), 52],
    ['EU 868 LongFast', lora({ region: Region.EU_868 }), 1],
    ['ANZ LongFast', lora({ region: Region.ANZ }), 52],
    ['2.4 GHz LongFast (wide LoRa)', lora({ region: Region.LORA_24 }), 103],
  ])('%s', (_name, settings, count) => {
    expect(frequencySlotCount(settings)).toBe(count);
  });

  it('counts as the radio’s firmware does: 2.7 rounds down, 2.8 to the nearest', () => {
    const anz433 = lora({ region: Region.ANZ_433 });
    expect(frequencySlotCount(anz433, '2.7.15.567b8ea')).toBe(6);
    expect(frequencySlotCount(anz433, '2.8.3.65961e2')).toBe(7);
    expect(frequencySlotCount(anz433)).toBe(7);
  });

  it('has none for a custom modem, an unset region or a band it does not cover', () => {
    expect(frequencySlotCount(lora({ usePreset: false }))).toBeNull();
    expect(frequencySlotCount(lora({ region: Region.UNSET }))).toBeNull();
    expect(frequencySlotCount(lora({ region: Region.ITU1_2M }))).toBeNull();
    expect(frequencySlotCount(lora({ modemPreset: Preset.NARROW_FAST }))).toBeNull();
  });
});

describe('frequencySlot', () => {
  it('puts an unnamed US LongFast channel on slot 20, firmware’s default', () => {
    expect(frequencySlot(US_LONG_FAST, '')).toBe(20);
    expect(frequencySlot(US_LONG_FAST, 'LongFast')).toBe(20);
  });

  it('is picked by the primary channel’s name: a club and a free party differ', () => {
    expect(frequencySlot(US_LONG_FAST, 'Club')).toBe(92);
    expect(frequencySlot(US_LONG_FAST, 'Party')).toBe(6);
  });

  it('is the pinned slot when channel_num sets one', () => {
    expect(frequencySlot(lora({ channelNum: 92 }), 'Party')).toBe(92);
  });

  it('follows the name past the last slot on 2.8, and wraps on 2.7', () => {
    const pastEnd = lora({ channelNum: 105 });
    expect(frequencySlot(pastEnd, 'Party', '2.8.3')).toBe(6);
    expect(frequencySlot(pastEnd, 'Party', '2.7.26')).toBe(1);
  });

  it('has one slot on EU 868 whatever the name', () => {
    const eu = lora({ region: Region.EU_868 });
    expect(frequencySlot(eu, 'Club')).toBe(1);
    expect(frequencySlot(eu, 'Party')).toBe(1);
  });

  it('has none on a fixed frequency', () => {
    expect(frequencySlot(lora({ overrideFrequency: 915.5 }), 'Club')).toBeNull();
  });

  it('never goes past MAX_FREQUENCY_SLOT (China, LongSlow)', () => {
    expect(MAX_FREQUENCY_SLOT).toBe(320);
    expect(frequencySlotCount(lora({ region: Region.CN, modemPreset: Preset.LONG_SLOW }))).toBe(
      320,
    );
  });
});

describe('channelSetAtSlot', () => {
  it('pins the slot and leaves the channels and the original as they were', () => {
    const party = channelSetWithKey(new Uint8Array(32).fill(1));
    const pinned = channelSetAtSlot(party, 92);
    expect(pinned.loraConfig!.channelNum).toBe(92);
    expect(pinned.settings).toEqual(party.settings);
    expect(party.loraConfig!.channelNum).toBe(0);
  });
});
