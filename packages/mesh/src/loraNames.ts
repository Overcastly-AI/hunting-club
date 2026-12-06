/**
 * A radio's LoRa region, modem preset, device role and channel names in the words other Meshtastic apps use.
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
 * The radio's device role as other Meshtastic apps name it: "Client", "Client Mute", "Tracker",
 * "Router Late". Null before the radio's device settings are read.
 */
export function roleName(device: Config.Config_DeviceConfig | undefined): string | null {
  if (!device) return null;
  const name = Config.Config_DeviceConfig_Role[device.role];
  return name ? titleWords(name, ' ') : null;
}

/** An enum name in other Meshtastic apps' words: "LONG_FAST" to "LongFast" (joined by `join`). */
function titleWords(name: string, join: string): string {
  return name
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(join);
}

/**
 * "LongFast", "MediumSlow", "ShortTurbo" (the firmware's own names: an unnamed channel is called
 * by its preset), or "Custom" for a radio set by bandwidth and spreading factor instead.
 */
export function presetName(lora: LoRaConfig | undefined): string | null {
  if (!lora) return null;
  if (!lora.usePreset) return 'Custom';
  const name = Preset[lora.modemPreset];
  return name ? titleWords(name, '') : null;
}

/** A channel's name as the radio shows it: its own, or its preset's when it has none. */
export function channelDisplayName(name: string, lora: LoRaConfig | undefined): string {
  return name || presetName(lora) || '';
}
