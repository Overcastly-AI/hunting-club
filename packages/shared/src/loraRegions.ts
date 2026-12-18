// The radio regions a club can pick, in plain words (UI Director, 2026-12-11: "a free-text box
// is jargon a hunter can't answer, and a typo silently puts radios on the wrong band"). One list
// for the web's Club settings and the app's Edit club; the codes are stock Meshtastic's own
// LoRa region names (Config.LoRaConfig.RegionCode, checked in packages/mesh), so a club's region
// goes onto its radios unchanged. Shown to club admins only: members see a radio's region only
// on the app's Advanced radio screen.

import { pointsBounds, polygonRings } from './tiles/maps';

/** A region's box on the map: west, south, east, north (degrees). */
type Box = readonly [west: number, south: number, east: number, north: number];

export interface LoraRegion {
  /** The firmware's region code (RegionCode name): what the club API stores. */
  code: string;
  /** Where it is used, in plain words. */
  place: string;
  /** Its band. */
  band: string;
  /**
   * Where a property in it most likely is, most specific first in LORA_REGIONS order: the
   * default for a club whose property line sits inside (regionAt). None: never suggested.
   */
  boxes?: readonly Box[];
}

/**
 * Every region a club can choose, the most used first. Order matters for regionAt: a country
 * inside a wider box (Ukraine and Russia before Europe, Thailand before China) comes before it.
 */
export const LORA_REGIONS: readonly LoraRegion[] = [
  { code: 'US', place: 'United States and Canada', band: '915 MHz', boxes: [[-170, 14, -50, 72]] },
  { code: 'UA_868', place: 'Ukraine', band: '868 MHz', boxes: [[22, 44, 40.3, 52.4]] },
  { code: 'KZ_863', place: 'Kazakhstan', band: '863 MHz', boxes: [[46.5, 40.5, 87.4, 55.5]] },
  { code: 'JP', place: 'Japan', band: '920 MHz', boxes: [[129, 30, 146, 46]] },
  { code: 'KR', place: 'South Korea', band: '920 MHz', boxes: [[125, 33, 130, 38.7]] },
  { code: 'TW', place: 'Taiwan', band: '923 MHz', boxes: [[119.3, 21.8, 122.1, 25.4]] },
  { code: 'PH_915', place: 'Philippines', band: '915 MHz', boxes: [[116.9, 4.5, 126.7, 21.2]] },
  { code: 'SG_923', place: 'Singapore', band: '923 MHz', boxes: [[103.6, 1.15, 104.1, 1.48]] },
  { code: 'MY_919', place: 'Malaysia', band: '919 MHz', boxes: [[99.6, 0.8, 119.3, 7.4]] },
  { code: 'TH', place: 'Thailand', band: '920 MHz', boxes: [[97.3, 5.6, 105.7, 20.5]] },
  { code: 'NP_865', place: 'Nepal', band: '865 MHz', boxes: [[80, 26.3, 88.2, 30.5]] },
  { code: 'IN', place: 'India', band: '865 MHz', boxes: [[68, 6.5, 97.5, 35.7]] },
  { code: 'CN', place: 'China', band: '470 MHz', boxes: [[73.5, 18, 135, 53.6]] },
  {
    code: 'RU',
    place: 'Russia',
    band: '868 MHz',
    boxes: [
      [32, 50, 180, 82],
      [37, 42, 180, 82],
    ],
  },
  { code: 'EU_868', place: 'Europe and the UK', band: '868 MHz', boxes: [[-25, 34, 45, 72]] },
  { code: 'NZ_865', place: 'New Zealand', band: '865 MHz', boxes: [[165, -48, 179.9, -33]] },
  { code: 'ANZ', place: 'Australia', band: '915 MHz', boxes: [[110, -45, 155, -9]] },
  { code: 'BR_902', place: 'Brazil', band: '902 MHz', boxes: [[-74, -34, -34, 5.3]] },
  { code: 'EU_433', place: 'Europe, low band', band: '433 MHz' },
  { code: 'UA_433', place: 'Ukraine, low band', band: '433 MHz' },
  { code: 'MY_433', place: 'Malaysia, low band', band: '433 MHz' },
  { code: 'PH_433', place: 'Philippines, low band', band: '433 MHz' },
  { code: 'PH_868', place: 'Philippines, 868 band', band: '868 MHz' },
  { code: 'ANZ_433', place: 'Australia and New Zealand, low band', band: '433 MHz' },
  { code: 'KZ_433', place: 'Kazakhstan, low band', band: '433 MHz' },
  { code: 'LORA_24', place: 'Worldwide, 2.4 GHz radios only', band: '2.4 GHz' },
];

/** Every region code a club may save. */
export const LORA_REGION_CODES: readonly string[] = LORA_REGIONS.map((r) => r.code);

/** The region a new club starts on (and the fallback when its property is nowhere listed). */
export const DEFAULT_LORA_REGION = 'US';

/** A region by code, or undefined for one not in the list (a club saved before it). */
export const loraRegion = (code: string | null | undefined): LoraRegion | undefined =>
  LORA_REGIONS.find((r) => r.code === code);

/** "United States and Canada (915 MHz)": a region as the picker names it. */
export const loraRegionLabel = (region: LoraRegion): string => `${region.place} (${region.band})`;

/**
 * The region a point most likely lies in (a property line's middle), else null: what the
 * picker suggests for a club whose property is there.
 */
export function regionAt(lon: number, lat: number): LoraRegion | null {
  const inside = ([w, s, e, n]: Box) => lon >= w && lon <= e && lat >= s && lat <= n;
  return LORA_REGIONS.find((r) => r.boxes?.some(inside)) ?? null;
}

/**
 * The region of a club's property line (the middle of its box), else null: the picker's default
 * where the club's saved region is not in the list, and what it offers when they differ.
 */
export function propertyRegion(
  line: { coordinates: unknown } | null | undefined,
): LoraRegion | null {
  const points = line ? polygonRings(line).flat() : [];
  const box = pointsBounds(points);
  return box ? regionAt((box[0] + box[2]) / 2, (box[1] + box[3]) / 2) : null;
}
