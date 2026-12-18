// The regions our pre-built archives are built from (the contours and public land build the same
// list): each its bounds and the US states whose PAD-US downloads it reads. Which regions are
// built, and under which version: tileCoverage.ts TILE_COVERAGE (infra/README.md "Contours",
// "Public land").
import type { Bounds } from './maps';
import { SAMPLE_PACK } from '../sample';
import {
  DEV_CLUBS_REGION,
  LOWER_48_STATES,
  stateRegionId,
  type CoverageStateCode,
} from './tileCoverage';

export type TileRegion = {
  label: string;
  bounds: Bounds;
  /** Two-letter codes of the states it lies in (PAD-US is downloaded by state). */
  states: readonly string[];
};

export const TILE_REGIONS: Readonly<Record<string, TileRegion>> = {
  ...Object.fromEntries(
    (Object.keys(LOWER_48_STATES) as CoverageStateCode[]).map((code) => {
      const { label, bounds } = LOWER_48_STATES[code];
      return [stateRegionId(code), { label, bounds: [...bounds], states: [code] }];
    }),
  ),
  // The dev clubs: the sample property (the demo club, the web's sign-in) and its pack's ground,
  // in Illinois.
  [DEV_CLUBS_REGION]: { label: 'Dev club areas', bounds: SAMPLE_PACK.bounds, states: ['IL'] },
};

/** Named regions (throws on a name TILE_REGIONS lacks). */
export function regionsNamed(names: readonly string[]): TileRegion[] {
  return names.map((name) => {
    const region = TILE_REGIONS[name];
    if (!region)
      throw new Error(`unknown region ${name}; known: ${Object.keys(TILE_REGIONS).join(', ')}`);
    return region;
  });
}
