/**
 * The frequency slot a stock Meshtastic radio tunes to, worked out as firmware does
 * (src/mesh/RadioInterface.cpp, checked against tags v2.7.15, v2.7.26, v2.8.0 and v2.8.3):
 *
 *   slots = count(band width / preset bandwidth)            (2.7: floor; 2.8: round)
 *   slot  = channel_num, when set (1-based)                 (2.7: wraps past `slots`;
 *                                                            2.8: past `slots` is cleared to 0)
 *         = djb2(primary channel name) % slots + 1, when channel_num is 0
 *
 * Only the primary channel's NAME picks the slot (an empty name means the preset's name); its key
 * does not. So two groups whose primaries have different names ("Club", "Party") are on different
 * frequencies unless one pins the other's slot in `channel_num`.
 *
 * Covers the bands every firmware handles alike (no gaps between slots, one bandwidth per preset).
 * Anything else (a custom modem, a fixed frequency, firmware 2.8's narrow, lite and ham bands)
 * has no slot here: null.
 */
import { Config } from './protobufs';
import { encodeUtf8 } from './runtime';

const Region = Config.Config_LoRaConfig_RegionCode;
const Preset = Config.Config_LoRaConfig_ModemPreset;

/** The LoRa fields that decide a radio's slot. */
export type SlotLoRa = Pick<
  Config.Config_LoRaConfig,
  'region' | 'usePreset' | 'modemPreset' | 'channelNum' | 'overrideFrequency'
>;

/** A band's edges (MHz, as firmware's float table has them) and whether it is 2.4 GHz wide LoRa. */
interface Band {
  start: number;
  end: number;
  wide?: true;
}

/** firmware `regions[]` (RDEF) for the bands with continuous slots. */
const BANDS: ReadonlyMap<Config.Config_LoRaConfig_RegionCode, Band> = new Map([
  [Region.US, { start: 902.0, end: 928.0 }],
  [Region.EU_433, { start: 433.0, end: 434.0 }],
  [Region.EU_868, { start: 869.4, end: 869.65 }],
  [Region.CN, { start: 470.0, end: 510.0 }],
  [Region.JP, { start: 920.5, end: 923.5 }],
  [Region.ANZ, { start: 915.0, end: 928.0 }],
  [Region.ANZ_433, { start: 433.05, end: 434.79 }],
  [Region.RU, { start: 868.7, end: 869.2 }],
  [Region.KR, { start: 920.0, end: 923.0 }],
  [Region.TW, { start: 920.0, end: 925.0 }],
  [Region.IN, { start: 865.0, end: 867.0 }],
  [Region.NZ_865, { start: 864.0, end: 868.0 }],
  [Region.TH, { start: 920.0, end: 925.0 }],
  [Region.UA_433, { start: 433.0, end: 434.7 }],
  [Region.UA_868, { start: 868.0, end: 868.6 }],
  [Region.MY_433, { start: 433.0, end: 435.0 }],
  [Region.MY_919, { start: 919.0, end: 924.0 }],
  [Region.SG_923, { start: 917.0, end: 925.0 }],
  [Region.PH_433, { start: 433.0, end: 434.7 }],
  [Region.PH_868, { start: 868.0, end: 869.4 }],
  [Region.PH_915, { start: 915.0, end: 918.0 }],
  [Region.KZ_433, { start: 433.075, end: 434.775 }],
  [Region.KZ_863, { start: 863.0, end: 868.0 }],
  [Region.NP_865, { start: 865.0, end: 868.0 }],
  [Region.BR_902, { start: 902.0, end: 907.5 }],
  [Region.LORA_24, { start: 2400.0, end: 2483.5, wide: true }],
]);

/** A preset's bandwidth (kHz; `wide` on 2.4 GHz) and the name firmware gives an unnamed channel. */
interface PresetInfo {
  kHz: number;
  wideKHz: number;
  name: string;
}

/** firmware modemPresetToParams and DisplayFormatters::getModemPresetDisplayName. */
const PRESETS: ReadonlyMap<Config.Config_LoRaConfig_ModemPreset, PresetInfo> = new Map([
  [Preset.LONG_FAST, { kHz: 250, wideKHz: 812.5, name: 'LongFast' }],
  [Preset.LONG_SLOW, { kHz: 125, wideKHz: 406.25, name: 'LongSlow' }],
  [Preset.LONG_MODERATE, { kHz: 125, wideKHz: 406.25, name: 'LongMod' }],
  [Preset.LONG_TURBO, { kHz: 500, wideKHz: 1625, name: 'LongTurbo' }],
  [Preset.MEDIUM_SLOW, { kHz: 250, wideKHz: 812.5, name: 'MediumSlow' }],
  [Preset.MEDIUM_FAST, { kHz: 250, wideKHz: 812.5, name: 'MediumFast' }],
  [Preset.MEDIUM_TURBO, { kHz: 500, wideKHz: 1625, name: 'MediumTurbo' }],
  [Preset.SHORT_SLOW, { kHz: 250, wideKHz: 812.5, name: 'ShortSlow' }],
  [Preset.SHORT_FAST, { kHz: 250, wideKHz: 812.5, name: 'ShortFast' }],
  [Preset.SHORT_TURBO, { kHz: 500, wideKHz: 1625, name: 'ShortTurbo' }],
]);

/** firmware's channel-name hash (djb2 over the name's UTF-8 bytes, unsigned 32-bit). */
export function firmwareNameHash(name: string): number {
  let hash = 5381;
  for (const byte of encodeUtf8(name)) hash = (Math.imul(hash, 33) + byte) >>> 0;
  return hash;
}

/** Firmware before 2.8 counts slots with floor() and wraps a pinned slot past the last one. */
function isBefore28(firmwareVersion: string | undefined): boolean {
  const match = /^(\d+)\.(\d+)/.exec(firmwareVersion ?? '');
  if (!match) return false;
  const [major, minor] = [Number(match[1]), Number(match[2])];
  return major < 2 || (major === 2 && minor < 8);
}

/**
 * How many slots the radio's band holds on its preset (firmware's float arithmetic), or null for
 * a band or modem this table does not cover. `firmwareVersion` as the radio reports it; unknown:
 * current firmware's rule.
 */
export function frequencySlotCount(lora: SlotLoRa, firmwareVersion?: string): number | null {
  const band = BANDS.get(lora.region);
  const preset = lora.usePreset ? PRESETS.get(lora.modemPreset) : undefined;
  if (!band || !preset) return null;
  const f = Math.fround;
  const span = f(f(band.end) - f(band.start));
  const width = f((band.wide ? preset.wideKHz : preset.kHz) / 1000);
  const count = (isBefore28(firmwareVersion) ? Math.floor : Math.round)(f(span / width));
  return count > 0 ? count : null;
}

/**
 * The slot (1-based, as `channel_num` takes it) a radio with these LoRa settings and this primary
 * channel name tunes to, or null when it has none here (see the file comment).
 */
export function frequencySlot(
  lora: SlotLoRa,
  primaryName: string,
  firmwareVersion?: string,
): number | null {
  const count = frequencySlotCount(lora, firmwareVersion);
  if (count === null || lora.overrideFrequency) return null;
  const pinned = lora.channelNum;
  if (pinned > 0 && pinned <= count) return pinned;
  if (pinned > 0 && isBefore28(firmwareVersion)) return ((pinned - 1) % count) + 1;
  const name = primaryName || PRESETS.get(lora.modemPreset)!.name;
  return (firmwareNameHash(name) % count) + 1;
}

/** The most slots any covered band holds on any preset: no radio has a slot past it. */
export const MAX_FREQUENCY_SLOT = Math.max(
  ...[...BANDS.keys()].flatMap((region) =>
    [...PRESETS.keys()].map(
      (modemPreset) =>
        frequencySlotCount({
          region,
          modemPreset,
          usePreset: true,
          channelNum: 0,
          overrideFrequency: 0,
        }) ?? 0,
    ),
  ),
);
