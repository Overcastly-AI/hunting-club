/**
 * A radio's LoRa region, modem preset and channel names in the words other Meshtastic apps use.
 * Shown read-only on the app's Advanced radio settings screen and nowhere else: hunters never see
 * channels, presets or regions (docs/SPEC.md "Channels and onboarding"). Never a key.
 */
import type { LoRaConfig } from './codec/channelUrl';
import { Config } from './protobufs';

const Region = Config.Config_LoRaConfig_RegionCode;
const Preset = Config.Config_LoRaConfig_ModemPreset;

/** "US", "EU 868", "ANZ"; null while the radio has no region set. */
export function regionName(lora: LoRaConfig | undefined): string | null {
  if (!lora || lora.region === Region.UNSET) return null;
  return Region[lora.region]?.replace(/_/g, ' ') ?? null;
}

/**
 * "LongFast", "MediumSlow", "ShortTurbo" (the firmware's own names: an unnamed channel is called
 * by its preset), or "Custom" for a radio set by bandwidth and spreading factor instead.
 */
export function presetName(lora: LoRaConfig | undefined): string | null {
  if (!lora) return null;
  if (!lora.usePreset) return 'Custom';
  const name = Preset[lora.modemPreset];
  if (!name) return null;
  return name
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}

/** A channel's name as the radio shows it: its own, or its preset's when it has none. */
export function channelDisplayName(name: string, lora: LoRaConfig | undefined): string {
  return name || presetName(lora) || '';
}
